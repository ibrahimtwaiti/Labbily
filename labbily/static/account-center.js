'use strict';
// R11: one profile stack for "My account" and an admin's member page (Settings › Members › Profile).
// The same cards render both: identity, details, availability, Google Calendar, channel access and teams for a member;
// notifications and password for your own account. Every value comes from the server; nothing here assumes a state.
const profileRoles = {admin: sv('مدير المؤسسة','Organization admin'), supervisor: sv('مشرف','Supervisor'), sales: sv('موظف محادثات','Conversation agent'),
  marketing: sv('تسويق','Marketing'), services: sv('خدمات','Services'), reader: sv('قراءة فقط','Read only'), provider: sv('مقدم الخدمة','Service provider')};
const profileErrors = {
  name_required: ['name', sv('اكتب الاسم.','Enter a name.')],
  invalid_phone: ['phone_local', sv('أدخل رقمًا صحيحًا لرمز الدولة المختار.','Enter a valid number for the selected country code.')],
  invalid_phone_country: ['phone_local', sv('اختر دولة الرقم من القائمة.','Choose the number’s country from the list.')],
  phone_country_mismatch: ['phone_local', sv('رمز الدولة لا يطابق الرقم. اختر الدولة الصحيحة.','The country code does not match the number. Choose the right country.')],
  grant_requires_inbox_member: ['channels', sv('صلاحيات القنوات لأدوار المحادثات فقط (مدير، مشرف، موظف محادثات).','Channel access is for conversation roles only (admin, supervisor, agent).')],
  invalid_primary_channel: ['primary_account_id', sv('اختر قناة متصلة.','Choose a connected channel.')]
};
const pf = {
  field: (id, label, control, help = '', full = false) => '<div class="cx-field' + (full ? ' cx-full' : '') + '"><label for="pf-' + id + '">' + label + '</label>' + control
    + '<p class="cx-help" id="pf-' + id + '-help">' + help + '</p><p class="cx-error" id="pf-' + id + '-error" hidden></p></div>',
  ctl: (id, attrs = '') => 'id="pf-' + id + '" name="' + id + '" aria-describedby="pf-' + id + '-help pf-' + id + '-error" ' + attrs,
  card: (id, title, lede, body, extra = '') => '<section class="cx-card' + extra + '" id="' + id + '" aria-labelledby="' + id + '-title"><h2 id="' + id + '-title">' + title + '</h2>'
    + (lede ? '<p class="cx-card-lede">' + lede + '</p>' : '') + body + '</section>',
  toggle: (name, label, checked, help = '', disabled = false) => '<div class="pf-switch-row"><label class="v3-switch"><input type="checkbox" role="switch" name="' + name + '"'
    + (checked ? ' checked' : '') + (disabled ? ' disabled' : '') + '><span class="v3-switch-track" aria-hidden="true"></span><span>' + esc(label) + '</span></label>'
    + (help ? '<p class="cx-help">' + esc(help) + '</p>' : '') + '</div>',
  initials: name => esc(String(name || '?').trim().slice(0, 1).toUpperCase() || '?')
};

// Country code + local number, the same picker as Organization / General (v36 rule: the country owns the code).
function profilePhone(p) {
  const dial = new Map(p.countries), names = (() => { try { const d = new Intl.DisplayNames([LANG], {type: 'region'}); return c => { try { return d.of(c) || c } catch { return c } } } catch { return c => c } })();
  const other = (() => { try { const d = new Intl.DisplayNames([LANG === 'ar' ? 'en' : 'ar'], {type: 'region'}); return c => { try { return d.of(c) || c } catch { return c } } } catch { return c => c } })();
  const digits = (p.phone || '').replace(/^\+/, '');
  const owners = code => p.countries.filter(([, d]) => d === code).map(([c]) => c);
  const codes = [...new Set(p.countries.map(([, d]) => d))].sort((a, b) => b.length - a.length);
  const explicit = digits && dial.has(p.phone_country) && digits.startsWith(dial.get(p.phone_country)) ? p.phone_country : '';
  const stored = explicit ? dial.get(explicit) : codes.find(c => digits.startsWith(c)) || '';
  const country = explicit || (owners(stored).length === 1 ? owners(stored)[0] : '');
  const local = digits ? digits.slice(stored.length) : '';
  const sorted = [...p.countries].map(([c]) => [c, names(c)]).sort((a, b) => a[1].localeCompare(b[1], LANG));
  const html = '<div class="cx-field"><span class="cx-label" id="pf-phone-label">' + sv('رقم الهاتف','Phone') + '</span><div class="cx-phone" role="group" aria-labelledby="pf-phone-label">'
    + '<select id="pf-phone_code" name="phone_code" data-search aria-label="' + sv('رمز الاتصال الدولي','International dialling code') + '"' + (p.can_edit_personal ? '' : ' disabled') + '><option value="">' + sv('الرمز','Code') + '</option>'
    + sorted.map(([c, n]) => '<option value="' + c + '" data-flag="' + c + '" data-short="+' + dial.get(c) + '" data-keywords="' + esc(other(c) + ' ' + c + ' ' + dial.get(c)) + '"' + (c === country ? ' selected' : '') + '>' + esc(n) + ' ⁦+' + dial.get(c) + '⁩</option>').join('') + '</select>'
    + '<input id="pf-phone_local" name="phone_local" type="tel" inputmode="tel" dir="ltr" maxlength="15" autocomplete="tel-national" aria-labelledby="pf-phone-label" aria-describedby="pf-phone_local-help pf-phone_local-error" value="' + esc(local) + '"' + (p.can_edit_personal ? '' : ' disabled') + '></div>'
    + '<p class="cx-help" id="pf-phone_local-help">' + (digits && !country ? sv('اختر دولة هذا الرقم؛ رمزه مشترك بين عدة دول.','Choose this number’s country; its code is shared by several countries.') : sv('اختياري. يُحفظ بالصيغة الدولية.','Optional. Saved in international format.')) + '</p>'
    + '<p class="cx-error" id="pf-phone_local-error" hidden></p></div>';
  const read = form => {
    const number = form.elements.phone_local.value.replace(/\D/g, '').replace(/^0+/, ''), code = form.elements.phone_code.value;
    if (!number) return {phone: '', phone_country: ''};
    if (dial.has(code)) return {phone: '+' + dial.get(code) + number, phone_country: code};
    return {phone: number === local ? p.phone : '+' + number, phone_country: ''};
  };
  return {html, read};
}

function profileIdentity(p, {own}) {
  const state = p.assignable ? (p.accepting ? ['on', sv('يستقبل المحادثات','Accepting conversations')] : ['off', sv('متوقف عن الاستقبال','Not accepting conversations')]) : null;
  return '<header class="pf-identity"><span class="pf-avatar" aria-hidden="true">' + pf.initials(p.name) + '</span><div class="pf-identity-text"><h2>' + esc(p.name) + '</h2>'
    + '<p><bdi dir="ltr">' + esc(p.email) + '</bdi></p><p class="pf-badges"><span class="cx-role">' + esc(profileRoles[p.role] || p.role) + '</span>'
    + (p.active ? '' : '<span class="status warning">' + sv('موقوف','Suspended') + '</span>')
    + (state ? '<span class="pf-presence" data-presence="' + state[0] + '"><span class="pf-dot" aria-hidden="true"></span>' + esc(state[1]) + '</span>' : '') + '</p></div>'
    + '</header>';
}

function profileDetails(p, phone) {
  const lang = [['', sv('حسب المتصفح','Browser default')], ['ar', 'العربية'], ['en', 'English']];
  const off = p.can_edit_personal ? '' : ' disabled';
  return pf.card('pf-details', sv('البيانات الشخصية','Personal details'), sv('يرى أعضاء المؤسسة الاسم والمسمى الوظيفي. البريد هو هوية الدخول ولا يُغيَّر هنا.','Your organization sees the name and job title. The email is the sign-in identity and is not changed here.'),
    '<div class="cx-grid">'
    + pf.field('name', sv('الاسم المعروض','Display name'), '<input ' + pf.ctl('name', 'required maxlength="120" autocomplete="name"' + off) + ' value="' + esc(p.name) + '">')
    + pf.field('email', sv('البريد الإلكتروني','Email'), '<input ' + pf.ctl('email', 'type="email" dir="ltr" readonly aria-readonly="true"') + ' value="' + esc(p.email) + '">', sv('للقراءة فقط.','Read-only.'))
    + phone.html
    + pf.field('job_title', sv('المسمى الوظيفي','Job title'), '<input ' + pf.ctl('job_title', 'maxlength="80" autocomplete="organization-title"' + off) + ' value="' + esc(p.job_title) + '">', sv('اختياري.','Optional.'))
    + pf.field('locale', sv('لغة الواجهة','Interface language'), '<select ' + pf.ctl('locale', off) + '>' + lang.map(([v, l]) => '<option value="' + v + '"' + (v === (p.locale || '') ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>',
      sv('تُستخدم عند تسجيل الدخول.','Used when you sign in.'))
    + '</div>');
}

// Availability: your own switch (inbox roles), and what happens at sign-in. An admin sets a member's limit.
function profileAvailability(p, {own, admin}) {
  if (!p.assignable) return pf.card('pf-availability', sv('التوفر','Availability'), sv('هذا الدور لا يستقبل محادثات، فلا يوجد مفتاح للتوفر.','This role does not receive conversations, so there is no availability switch.'), '');
  const login = [['keep', sv('كما كان عند الخروج','As it was when signing out')], ['on', sv('يستقبل المحادثات','Accepting conversations')], ['off', sv('متوقف عن الاستقبال','Not accepting')]];
  const body = (own ? pf.toggle('accepting', sv('استقبال محادثات جديدة','Accept new conversations'), p.accepting, sv('عند الإيقاف لا تُسند إليك محادثات جديدة تلقائيًا. محادثاتك الحالية تبقى معك.','When off, new conversations are not assigned to you automatically. Your current conversations stay with you.')) :
      '<p class="pf-readout"><span class="pf-presence" data-presence="' + (p.accepting ? 'on' : 'off') + '"><span class="pf-dot" aria-hidden="true"></span>' + esc(p.accepting ? sv('يستقبل المحادثات الآن','Accepting conversations now') : sv('متوقف عن الاستقبال الآن','Not accepting conversations now')) + '</span></p>')
    + '<div class="cx-grid">'
    + pf.field('accept_on_login', sv('الحالة بعد تسجيل الدخول','State after signing in'), '<select ' + pf.ctl('accept_on_login', own || admin ? '' : 'disabled') + ' data-save="' + (own ? 'login' : 'form') + '">' + login.map(([v, l]) => '<option value="' + v + '"' + (v === p.accept_on_login ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>')
    + pf.field('conversation_limit', sv('حد المحادثات المفتوحة','Open conversation limit'), '<input ' + pf.ctl('conversation_limit', 'type="number" min="0" max="500" inputmode="numeric"' + (admin && !own ? '' : ' disabled')) + ' value="' + esc(String(p.conversation_limit || 0)) + '">',
      sv('0 يعني حد المؤسسة. حد العضو يخفّض حد المؤسسة ولا يتجاوزه. يضبطه مدير المؤسسة.','0 uses the organization limit. A member’s limit can lower it, never raise it. Set by an organization admin.'))
    + '</div>';
  return pf.card('pf-availability', sv('التوفر واستقبال المحادثات','Availability and conversations'), '', body);
}

function profileChannels(p, {admin}) {
  const list = p.channels;
  if (!list.length) return pf.card('pf-channels', sv('صلاحيات القنوات','Channel access'), sv('لا توجد قنوات متصلة بعد.','No channels are connected yet.'), '');
  const name = c => esc(c.label) + ' <small>' + esc(c.channel) + '</small>';
  const editable = admin && p.assignable && p.role !== 'admin';
  const access = c => p.role === 'admin' ? sv('كل القنوات (مدير)','All channels (admin)') : !c.restricted ? sv('مفتوحة لكل أدوار المحادثات','Open to every conversation role')
    : c.granted ? sv('ممنوحة مباشرة','Granted directly') : c.via_team ? sv('عبر فريق','Through a team') : sv('لا وصول','No access');
  const rows = list.map(c => '<li class="pf-check-row">' + (editable ? '<label class="chip-check"><input type="checkbox" name="channels" value="' + esc(c.id) + '"' + (c.granted ? ' checked' : '') + '><span><bdi>' + name(c) + '</bdi></span></label>' : '<span><bdi>' + name(c) + '</bdi></span>')
    + '<span class="pf-meta">' + esc(access(c)) + '</span></li>').join('');
  const primary = pf.field('primary_account_id', sv('القناة الأساسية','Primary channel'), '<select ' + pf.ctl('primary_account_id', admin ? '' : 'disabled') + '><option value="">' + sv('بدون','None') + '</option>'
    + list.map(c => '<option value="' + esc(c.id) + '"' + (c.id === p.primary_account_id ? ' selected' : '') + '>' + esc(c.label) + '</option>').join('') + '</select>', sv('تُعرض أولًا عند بدء محادثة جديدة.','Shown first when starting a new conversation.'));
  return pf.card('pf-channels', sv('صلاحيات القنوات','Channel access'),
    sv('القناة المقيّدة يراها من مُنح الوصول إليها مباشرة أو عبر فريقه، والمديرون دائمًا. منح عضو وصولًا يجعل القناة مقيّدة.','A restricted channel is visible to members granted access directly or through a team, and always to admins. Granting a member access restricts the channel.'),
    '<ul class="pf-checks">' + rows + '</ul><div class="cx-grid">' + primary + '</div><p class="cx-error" id="pf-channels-error" hidden></p>');
}

function profileTeams(p, {admin}) {
  const count = p.teams.filter(t => t.member).length;
  if (!p.teams.length) return pf.card('pf-teams', sv('الفرق','Teams'), sv('لا توجد فرق بعد.','No teams yet.') + (admin ? ' <a href="/app/settings?section=teams&lang=' + LANG + '">' + sv('إنشاء فريق','Create a team') + '</a>' : ''), '');
  return pf.card('pf-teams', sv('الفرق','Teams') + ' <small class="pf-count">' + count + '</small>', sv('الفرق توزّع المحادثات وتمنح الوصول إلى القنوات.','Teams route conversations and grant channel access.'),
    '<ul class="pf-checks">' + p.teams.map(t => '<li class="pf-check-row">' + (admin ? '<label class="chip-check"><input type="checkbox" name="teams" value="' + esc(t.id) + '"' + (t.member ? ' checked' : '') + '><span>' + esc(t.name) + '</span></label>'
      : '<span>' + esc(t.name) + '</span><span class="pf-meta">' + (t.member ? sv('عضو','Member') : '—') + '</span>') + '</li>').join('') + '</ul>');
}

// Google Calendar: your own connection with its controls, or a member's safe status (never the account or events).
function calendarCopy(c) {
  const when = c.last_sync_at ? date(c.last_sync_at * 1000) : sv('لم تتم بعد','Not yet');
  if (c.platform !== 'available') return ['unavailable', sv('غير متاح','Not available'), sv('لم يُكمل مقدم الخدمة إعداد الربط مع Google بعد.','The service provider has not finished the Google setup yet.')];
  if (!c.enabled) return ['disabled', sv('غير مفعّل في المؤسسة','Off for this organization'), sv('يفعّله مدير المؤسسة من التطبيقات.','An organization admin turns it on in Apps.')];
  if (!c.connected) return ['available', sv('غير متصل','Not connected'), c.own ? sv('اربط تقويمك لتضيف مهامك إليه أو تستورد مواعيدك كمهام خاصة بك.','Connect your calendar to add your tasks to it or import your events as private tasks.') : sv('لم يربط العضو تقويمه.','This member has not connected a calendar.')];
  if (c.status === 'reauth') return ['reauth', sv('يلزم إعادة الربط','Reconnect needed'), sv('انتهى إذن Google أو أُلغي. أعد الربط لاستئناف المزامنة.','Google access ended or was revoked. Reconnect to resume syncing.')];
  if (c.status === 'error') return ['error', sv('خطأ في المزامنة','Sync error'), sv('آخر مزامنة: ','Last sync: ') + when];
  return ['connected', sv('متصل','Connected'), sv('آخر مزامنة: ','Last sync: ') + when];
}
function profileCalendar(c) {
  const [state, label, line] = calendarCopy(c);
  const tone = {connected: ' success', reauth: ' warning', error: ' warning'}[state] || '';
  let body = '<p class="pf-calendar-state"><span class="status' + tone + '" data-calendar-status="' + state + '">' + esc(label) + '</span> <span>' + esc(line) + '</span></p>';
  if (c.own && c.connected) {
    body += '<dl class="pf-facts"><div><dt>' + sv('الحساب','Account') + '</dt><dd><bdi dir="ltr">' + esc(c.account || '') + '</bdi></dd></div><div><dt>' + sv('التقويم','Calendar') + '</dt><dd><bdi>' + esc(c.calendar === 'primary' ? sv('التقويم الأساسي','Primary calendar') : c.calendar) + '</bdi></dd></div>'
      + (c.pending ? '<div><dt>' + sv('بانتظار المزامنة','Waiting to sync') + '</dt><dd>' + c.pending + '</dd></div>' : '')
      + (c.read_only_series ? '<div><dt>' + sv('سلاسل متكررة للقراءة فقط','Read-only recurring series') + '</dt><dd>' + c.read_only_series + '</dd></div>' : '') + '</dl>'
      + '<div class="pf-prefs">' + pf.toggle('import_enabled', sv('استيراد مواعيدي كمهام خاصة','Import my events as private tasks'), c.import_enabled, sv('من التقويم الأساسي فقط: 30 يومًا مضت و90 يومًا قادمة، ثم التغييرات أولًا بأول. السلاسل المتكررة تبقى للقراءة فقط.','From the primary calendar only: 30 days back and 90 ahead, then changes as they happen. Recurring series stay read-only.'))
      + pf.toggle('share_details', sv('إرسال وصف المهمة مع الحدث','Send the task description with the event'), c.share_details, sv('بدونه يُرسل العنوان والموعد فقط.','Without it, only the title and time are sent.')) + '</div>';
  }
  const actions = [];
  if (c.own && c.platform === 'available' && c.enabled) {
    if (!c.connected) actions.push('<button type="button" class="cx-btn cx-primary" data-calendar-connect>' + sv('ربط تقويم Google','Connect Google Calendar') + '</button>');
    else {
      if (c.status === 'reauth' || c.status === 'error') actions.push('<button type="button" class="cx-btn cx-primary" data-calendar-connect>' + sv('إعادة الربط','Reconnect') + '</button>');
      if (c.status === 'connected') actions.push('<button type="button" class="cx-btn cx-secondary" data-calendar-sync>' + sv('مزامنة الآن','Sync now') + '</button>');
      actions.push('<button type="button" class="cx-btn cx-secondary" data-calendar-disconnect>' + sv('فصل التقويم','Disconnect') + '</button>');
    }
  } else if (c.own && c.connected) actions.push('<button type="button" class="cx-btn cx-secondary" data-calendar-disconnect>' + sv('فصل التقويم','Disconnect') + '</button>');
  if (c.own && !c.enabled && me.role === 'admin' && c.platform === 'available') actions.push('<a class="cx-btn cx-secondary" href="/app/channels?app=google_calendar&lang=' + LANG + '">' + sv('فتح التطبيقات','Open Apps') + '</a>');
  body += actions.length ? '<div class="pf-actions">' + actions.join('') + '</div>' : '';
  body += '<p class="cx-error" data-calendar-error role="alert" hidden></p>';
  return pf.card('calendar', sv('تقويم Google','Google Calendar'), c.own ? '' : sv('يرى المدير حالة الاتصال فقط، دون الحساب أو المواعيد.','Admins see the connection status only, never the account or events.'), body);
}
const calendarErrors = {google_calendar_disabled: sv('أوقفت مؤسستك تطبيق تقويم Google.','Your organization turned Google Calendar off.'),
  google_calendar_not_configured: sv('تقويم Google غير متاح بعد.','Google Calendar is not available yet.'), calendar_sync_recently_requested: sv('طُلبت مزامنة قبل قليل. حاول بعد دقيقة.','A sync was requested a moment ago. Try again in a minute.'),
  calendar_not_connected: sv('التقويم غير متصل.','The calendar is not connected.')};
function bindProfileCalendar(root, reload) {
  const card = root.querySelector('#calendar');
  if (!card) return;
  const error = card.querySelector('[data-calendar-error]');
  const run = async (button, action) => {
    button.disabled = true; error.hidden = true;
    try { await action(); } catch (e) { error.textContent = calendarErrors[e.code] || serviceError(e); error.hidden = false; button.disabled = false; }
  };
  card.querySelector('[data-calendar-connect]')?.addEventListener('click', e => run(e.currentTarget, async () => {
    const r = await send('/v2/calendar/oauth/start', 'POST', {return_to: '/app/account'});
    const target = new URL(r.authorization_url);
    if (target.origin !== 'https://accounts.google.com') throw new Error(sv('عنوان تفويض غير متوقع.','Unexpected authorization address.'));
    location.assign(target.href);
  }));
  card.querySelector('[data-calendar-sync]')?.addEventListener('click', e => run(e.currentTarget, async () => {
    await send('/v2/calendar/connection/sync', 'POST', {});
    toast(sv('ستبدأ المزامنة خلال دقائق.','Sync will start within minutes.'), 'success');
    e.currentTarget.disabled = false;
  }));
  card.querySelector('[data-calendar-disconnect]')?.addEventListener('click', e => run(e.currentTarget, async () => {
    if (!await confirmDialog({title: sv('فصل تقويم Google؟','Disconnect Google Calendar?'), body: sv('تتوقف المزامنة ويُحذف إذن Labbily. لا تُحذف مهامك ولا أحداثك في Google.','Syncing stops and Labbily’s access is removed. Your tasks and your Google events are not deleted.'), confirm: sv('فصل','Disconnect'), danger: true})) { e.currentTarget.disabled = false; return; }
    await api('/v2/calendar/connection', {method: 'DELETE', body: '{}'});
    toast(sv('فُصل التقويم','Calendar disconnected'), 'success');
    await reload();
  }));
  card.querySelectorAll('.pf-prefs input[type=checkbox]').forEach(input => input.addEventListener('change', () => run(input, async () => {
    await send('/v2/calendar/connection', 'PUT', {[input.name]: input.checked});
    input.disabled = false;
    toast(sv('حُفظ التفضيل','Preference saved'), 'success');
  }).then(() => { if (!error.hidden) input.checked = !input.checked; })));
}

function profileSecurity() {
  const pw = (id, label, auto) => '<div class="cx-field"><label for="pf-' + id + '">' + label + '</label><div class="pf-password"><input id="pf-' + id + '" name="' + id + '" type="password" required minlength="' + (id === 'new_password' ? 12 : 1) + '" maxlength="200" autocomplete="' + auto + '" dir="ltr">'
    + '<button type="button" class="pf-reveal" data-reveal="pf-' + id + '" aria-pressed="false" aria-controls="pf-' + id + '" aria-label="' + esc(sv('إظهار ','Show ') + label) + '">' + sv('إظهار','Show') + '</button></div></div>';
  return '<form id="pf-security" class="cx-card" aria-labelledby="pf-security-title" novalidate><h2 id="pf-security-title">' + sv('الأمان وكلمة المرور','Security and password') + '</h2>'
    + '<p class="cx-card-lede">' + sv('تغيير كلمة المرور يُنهي كل الجلسات، بما فيها هذه الجلسة، ثم تسجّل الدخول من جديد.','Changing the password ends every session, including this one, then you sign in again.') + '</p>'
    + '<div class="cx-grid">' + pw('current_password', sv('كلمة المرور الحالية','Current password'), 'current-password') + pw('new_password', sv('كلمة المرور الجديدة','New password'), 'new-password') + '</div>'
    + '<p class="cx-error" id="pf-security-error" role="alert" hidden></p><div class="cx-savebar"><button type="submit" class="cx-btn cx-primary">' + sv('تحديث كلمة المرور','Update password') + '</button></div></form>';
}
function bindProfileSecurity(root) {
  const form = root.querySelector('#pf-security');
  if (!form) return;
  form.querySelectorAll('[data-reveal]').forEach(b => b.onclick = () => {
    const input = form.querySelector('#' + b.dataset.reveal), show = input.type === 'password';
    input.type = show ? 'text' : 'password'; b.setAttribute('aria-pressed', String(show));
    b.textContent = show ? sv('إخفاء','Hide') : sv('إظهار','Show');
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const error = form.querySelector('#pf-security-error');
    error.hidden = true;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const d = Object.fromEntries(new FormData(form));
    form.setAttribute('aria-busy', 'true');
    try { await send('/auth/password', 'POST', d); location.replace(workspaceLoginPath()); }
    catch (err) { error.textContent = serviceError(err); error.hidden = false; form.removeAttribute('aria-busy'); }
  });
}

// One details form with a save bar. Own page: personal fields; admin member page: personal + organization fields.
function bindProfileForm(root, p, phone, {own, admin, memberId, reload}) {
  const form = root.querySelector('#pf-form');
  // A supervisor reads a member's profile: no save bar, nothing to bind.
  if (!form?.querySelector('[type=submit]')) return;
  const state = form.querySelector('.cx-state'), submit = form.querySelector('[type=submit]'), cancel = form.querySelector('[data-pf-cancel]');
  const shell = root.closest('.settings-shell');
  const orgFields = admin && !own;
  const read = () => {
    const f = form.elements, body = {name: f.name.value.trim(), job_title: f.job_title.value.trim(), locale: f.locale.value, ...phone.read(form)};
    if (orgFields) {
      body.conversation_limit = Number(f.conversation_limit?.value || 0);
      if (f.accept_on_login) body.accept_on_login = f.accept_on_login.value;
      body.teams = [...form.querySelectorAll('[name=teams]:checked')].map(i => i.value);
      if (form.querySelector('[name=channels]')) body.channels = [...form.querySelectorAll('[name=channels]:checked')].map(i => i.value);
      if (f.primary_account_id) body.primary_account_id = f.primary_account_id.value;
    }
    return body;
  };
  let saved = JSON.stringify(read());
  const sync = () => {
    const dirty = JSON.stringify(read()) !== saved;
    submit.disabled = cancel.disabled = !dirty || form.getAttribute('aria-busy') === 'true';
    if (dirty) { form.dataset.state = 'dirty'; state.textContent = sv('لديك تغييرات لم تُحفظ.','You have unsaved changes.'); }
    else if (form.dataset.state === 'dirty') { form.dataset.state = ''; state.textContent = ''; }
    if (shell) shell.dataset.dirty = dirty ? '1' : '';
  };
  form.addEventListener('input', sync); form.addEventListener('change', sync);
  cancel.onclick = () => reload();
  form.addEventListener('submit', async e => {
    e.preventDefault(); e.stopPropagation();
    form.querySelectorAll('.cx-error').forEach(x => { x.hidden = true; x.textContent = ''; });
    form.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
    const body = read();
    if (!body.name) { const box = form.querySelector('#pf-name-error'); box.textContent = profileErrors.name_required[1]; box.hidden = false; form.elements.name.setAttribute('aria-invalid', 'true'); form.elements.name.focus(); return; }
    form.setAttribute('aria-busy', 'true'); form.dataset.state = 'saving'; state.textContent = sv('جارٍ الحفظ…','Saving…'); submit.disabled = cancel.disabled = true;
    try {
      const r = await send(own ? '/v2/me/profile' : '/v2/workspace/members/' + encodeURIComponent(memberId) + '/profile', 'PUT', body);
      form.removeAttribute('aria-busy');
      if (own && me) { me.name = r.name; me.locale = r.locale; }
      saved = JSON.stringify(read()); form.dataset.state = 'saved'; state.textContent = sv('حُفظت التغييرات.','Changes saved.');
      if (shell) shell.dataset.dirty = '';
      sync();
    } catch (err) {
      form.removeAttribute('aria-busy');
      const known = profileErrors[err.code];
      if (known) { const box = form.querySelector('#pf-' + known[0] + '-error'); if (box) { box.textContent = known[1]; box.hidden = false; } form.querySelector('#pf-' + known[0])?.setAttribute('aria-invalid', 'true'); }
      form.dataset.state = 'error'; state.textContent = known ? sv('راجع الحقول المظللة.','Check the highlighted fields.') : serviceError(err);
      sync();
    }
  });
  sync();
}
function bindOwnAvailability(root) {
  const toggle = root.querySelector('#pf-availability [name=accepting]');
  toggle?.addEventListener('change', async e => {
    e.stopPropagation(); toggle.disabled = true;
    try { const r = await send('/v2/me/availability', 'PUT', {accepting: toggle.checked}); if (me) me.accepting = r.accepting; paintPresence(); toast(r.accepting ? sv('أنت تستقبل المحادثات','You are accepting conversations') : sv('أوقفت استقبال المحادثات','You stopped accepting conversations'), 'success'); }
    catch (err) { toggle.checked = !toggle.checked; toast(serviceError(err), 'error'); }
    finally { toggle.disabled = false; }
  });
  toggle?.addEventListener('input', e => e.stopPropagation());
  const login = root.querySelector('#pf-availability [data-save=login]');
  login?.addEventListener('change', async e => {
    e.stopPropagation();
    try { await send('/v2/me/login-availability', 'PUT', {accept_on_login: login.value}); toast(sv('حُفظ التفضيل','Preference saved'), 'success'); }
    catch (err) { toast(serviceError(err), 'error'); }
  });
  login?.addEventListener('input', e => e.stopPropagation());
}

async function renderProfile(panel, {memberId = '', own}) {
  const p = await api(own ? '/v2/me/profile' : '/v2/workspace/members/' + encodeURIComponent(memberId) + '/profile');
  if (!panel.isConnected) return;
  const admin = me.role === 'admin';
  const phone = profilePhone(p);
  const reload = () => renderProfile(panel, {memberId, own});
  const editable = own ? true : admin;
  const formCards = profileDetails(p, phone) + (own ? '' : profileAvailability(p, {own, admin}) + profileChannels(p, {admin}) + profileTeams(p, {admin}));
  const savebar = editable ? '<div class="cx-savebar"><p class="cx-state" role="status" aria-live="polite"></p><button type="button" class="cx-btn cx-secondary" data-pf-cancel disabled>' + sv('تجاهل التغييرات','Discard changes') + '</button>'
    + '<button type="submit" class="cx-btn cx-primary" disabled>' + sv('حفظ التغييرات','Save changes') + '</button></div>' : '';
  panel.innerHTML = '<div class="cx-stack pf-stack" data-profile="' + (own ? 'self' : 'member') + '">'
    + (own ? '' : '<a class="pf-back" href="' + esc(location.pathname + '?' + new URLSearchParams([...new URLSearchParams(location.search)].filter(([k]) => k !== 'member'))) + '">' + icon('arrow') + '<span>' + sv('كل الأعضاء','All members') + '</span></a>')
    + profileIdentity(p, {own})
    + '<form id="pf-form" class="cx-stack" novalidate>' + formCards + savebar + '</form>'
    + (own ? profileAvailability(p, {own, admin}) : '')
    + profileCalendar(p.calendar)
    + (own && p.assignable ? '<section class="cx-card" id="pf-notifications" aria-labelledby="pf-notifications-title"><h2 id="pf-notifications-title">' + sv('الإشعارات وساعات الهدوء','Notifications and quiet hours') + '</h2><div data-notifications></div></section>' : '')
    + (own ? profileSecurity() : '')
    + (!own && admin ? '<p class="cx-help pf-footnote">' + sv('يتغير الدور وحالة الوصول من قائمة الأعضاء. لا يوجد نقل لملكية المؤسسة في Labbily: مديرو المؤسسة هم مالكوها.','Role and access status change from the members list. Labbily has no ownership transfer: organization admins own the organization.') + '</p>' : '')
    + '</div>';
  bindProfileForm(panel, p, phone, {own, admin, memberId, reload});
  if (own) { bindOwnAvailability(panel); bindProfileSecurity(panel); }
  bindProfileCalendar(panel, reload);
  const notes = panel.querySelector('[data-notifications]');
  if (notes) await notificationSettings(notes).catch(err => { notes.textContent = serviceError(err); });
  const flag = new URLSearchParams(location.search).get('calendar');
  if (own && flag) {
    toast(flag === 'connected' ? sv('رُبط تقويم Google','Google Calendar connected') : sv('لم يُربط التقويم: لم تُمنح الموافقة.','The calendar was not connected: consent was not given.'), flag === 'connected' ? 'success' : 'error');
    const url = new URL(location.href); url.searchParams.delete('calendar'); history.replaceState(history.state, '', url);
  }
  if (location.hash === '#calendar') panel.querySelector('#calendar')?.scrollIntoView({block: 'start'});
  return p;
}

// Account route: inside the settings shell for organization members; a provider has only the password card.
async function accountPage(main) {
  if (!me.tenant_id) {
    main.innerHTML = heading(sv('إعدادات الحساب','Account settings'), '') + '<div class="cx-stack pf-stack">' + profileSecurity() + '</div>';
    bindProfileSecurity(main);
    return;
  }
  await settingsPage(main, 'account', panel => renderProfile(panel, {own: true}));
}
async function memberProfilePage(panel, memberId) {
  const shell = panel.closest('.settings-shell');
  if (shell) shell.dataset.layout = 'form';
  const p = await renderProfile(panel, {memberId, own: memberId === me.id});
  const title = shell?.querySelector('.cx-head h1');
  if (title && p) title.textContent = p.name;
}

let freshInvitation='';
const roleOptions=['sales','supervisor','marketing','services','reader','admin'];
async function teamView(main){
 const admin=me.role==='admin',manager=admin||me.role==='supervisor';
 const profileId=new URLSearchParams(location.search).get('member');
 if(profileId&&typeof memberProfilePage==='function'){await memberProfilePage(main,profileId);return}
 const profileHref=id=>{const url=new URL(location.href);url.searchParams.set('member',id);return url.pathname+url.search};
 const [data,invites]=await Promise.all([api('/team'),admin?api('/v2/workspace/invitations'):[]]);
 const link=freshInvitation;freshInvitation='';
 const inviteState=s=>s==='expired'?sv('منتهية','Expired'):sv('بانتظار القبول','Pending');
 main.innerHTML=heading(tr("فريق العمل"),sv('ادعُ الأعضاء واضبط أدوارهم وأوقف الوصول عند الحاجة.','Invite members, set their roles and suspend access when needed.'),admin?`<div class="actions">${button('invite-member',sv('+ دعوة عضو','+ Invite member'))}</div>`:'')
  +(link?`<section class="invite-link-box">${alertBox({tone:'success',title:sv('أُنشئت الدعوة','Invitation created'),body:sv('انسخ رابط الدعوة وأرسله للعضو بنفسك. يظهر مرة واحدة، ويُستخدم مرة واحدة، وتنتهي صلاحيته بعد 7 أيام.','Copy this invitation link and send it to the member yourself. It is shown once, works once and expires after 7 days.'),action:button('copy-invite',sv('نسخ الرابط','Copy link'),'small')})}<input id="invite-link" readonly dir="ltr" value="${esc(link)}" aria-label="${sv('رابط الدعوة','Invitation link')}"></section>`:'')
  +table([tr("الاسم"),tr("البريد"),tr("الدور"),tr("الحالة"),''],data.map(t=>`<tr><td>${manager||t.id===me.id?`<a href="${esc(profileHref(t.id))}" data-member-profile>${esc(t.name)}</a>`:esc(t.name)}</td><td dir="ltr">${esc(t.email)}</td><td>${esc(labels[t.role])}</td><td>${t.active?tr("نشط"):tr("موقوف")}</td><td>${t.id!==me.id?(admin?`<button class="light small" data-member="${t.id}">${tr("تعديل")}</button>`:''):tr("أنت")}</td></tr>`))
  +(admin?`<h2>${sv('الدعوات المعلقة','Pending invitations')}</h2>`+(invites.length?table([tr("البريد"),tr("الدور"),tr("الحالة"),sv('تنتهي','Expires'),''],invites.map(i=>`<tr><td dir="ltr">${esc(i.email)}</td><td>${esc(labels[i.role])}</td><td>${inviteState(i.status)}</td><td>${date(i.expires_at*1000)}</td><td><button class="light small" data-invite-resend="${esc(i.id)}">${sv('رابط جديد','New link')}</button> <button class="light small" data-invite-revoke="${esc(i.id)}">${sv('إلغاء','Revoke')}</button></td></tr>`)):empty(sv('لا توجد دعوات معلقة','No pending invitations'),sv('ادعُ أعضاء الفريق ليختاروا كلمات مرورهم بأنفسهم.','Invite teammates so they set their own passwords.'))):'');
 if(!admin)return;
 const copy=main.querySelector('#copy-invite');
 if(copy)copy.onclick=async()=>{const input=main.querySelector('#invite-link');input.select();try{await navigator.clipboard.writeText(input.value);toast(sv('تم نسخ الرابط','Link copied'))}catch{toast(sv('حدّد الرابط وانسخه يدويًا','Select the link and copy it manually'))}};
 main.querySelector('#invite-member').onclick=()=>modal(sv('دعوة عضو','Invite member'),field('email',tr("البريد"),'email')+select('role',tr("الدور"),roleOptions),async d=>{const r=await send('/v2/workspace/invitations','POST',d);freshInvitation=location.origin+r.accept_path});
 wireRows('data-member',id=>{const t=data.find(x=>x.id===id);modal(tr("تعديل ")+t.name,select('role',tr("الدور"),roleOptions,t.role)+select('active',tr("الوصول"),[['yes',tr("نشط")],['no',tr("موقوف")]],t.active?'yes':'no')+(t.active?select('transfer_to',sv('عند الإيقاف: نقل المحادثات والمهام المفتوحة إلى','When suspending: move open conversations and tasks to'),[['',sv('إعادتها إلى قائمة الانتظار','Return them to the queue')],...data.filter(x=>x.active&&x.id!==id&&['admin','supervisor','sales'].includes(x.role)).map(x=>[x.id,x.name])],''):''),d=>send('/team/'+id,'PATCH',{role:d.role,active:d.active==='yes',...(d.active!=='yes'&&d.transfer_to?{transfer_to:d.transfer_to}:{})}))});
 wireRows('data-invite-resend',async id=>{const r=await send('/v2/workspace/invitations/'+id+'/resend','POST',{});freshInvitation=location.origin+r.accept_path;await renderDashboard(currentView)});
 wireRows('data-invite-revoke',async id=>{if(!await askConfirm(sv('إلغاء هذه الدعوة؟ لن يعمل الرابط بعد الآن.','Revoke this invitation? The link will stop working.')))return;await send('/v2/workspace/invitations/'+id+'/revoke','POST',{});toast(sv('أُلغيت الدعوة','Invitation revoked'));await renderDashboard(currentView)});
}
