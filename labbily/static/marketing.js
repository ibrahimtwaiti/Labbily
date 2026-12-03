'use strict';

function marketingAction(href, text, variant='') {
  return `<a class="button ${variant}" href="${esc(href)}">${esc(text)} ${icon('arrow')}</a>`;
}

function productDemo() {
  return `<section id="product-demo" tabindex="-1" class="section product-journey" aria-labelledby="journey-heading">
    <div class="journey-intro reveal">
      <p class="eyebrow">${sv('معاينة المنتج','Product walkthrough')}</p>
      <h2 id="journey-heading">${sv('من رسالة واردة إلى متابعة واضحة','From an incoming message to a clear next step')}</h2>
      <p>${sv('تابع طلب تعديل موعد توصيل عبر القناة والرد المقترح والتسليم للفريق. تعرض المعاينة بيانات اصطناعية؛ يعتمد تشغيل القنوات والوكيل على تفعيل الحساب والسياسات.','Follow a delivery change through the channel, suggested reply and team handoff. The walkthrough uses sample data. Live channels and agent actions depend on account setup and policy.')}</p>
      ${conversationArtwork()}
      <a class="card-link" href="/services/channel-api">${sv('متطلبات ربط القنوات','Channel requirements')} ${icon('arrow')}</a>
    </div>
    <div class="card journey-player">
      <div id="journey-steps" class="journey-steps"></div>
      <div id="journey-result" class="journey-result" aria-live="polite" aria-atomic="true"></div>
      <div class="journey-controls">
        ${button('journey-play',sv('تشغيل العرض','Play walkthrough'))}
        ${button('journey-reset',sv('من البداية','Start over'),'outline')}
      </div>
    </div>
  </section>`;
}

function mountProductDemo() {
  const root = document.querySelector('#product-demo');
  const player = root.querySelector('.journey-player');
  const steps = [
    ['messages', sv('الاستقبال','Receive'), sv('رسالة واردة من واتساب','Incoming WhatsApp message'),
      sv('ليان','Layan'), sv('هل يمكن تغيير موعد التوصيل إلى الخميس؟','Can I move my delivery to Thursday?')],
    ['book-open', sv('المعرفة','Knowledge'), sv('رجوع إلى سياسة التوصيل المعتمدة','Look up the approved delivery policy'),
      sv('معرفة الفريق','Team knowledge'), sv('تُراجع مواعيد التوصيل مع فريق الطلبات قبل تأكيدها.','The orders team checks delivery slots before confirming changes.')],
    ['ai-assistant', sv('الرد','Draft'), sv('اقتراح يراجعه الموظف','A draft for staff review'),
      sv('مسودة المساعد','Assistant draft'), sv('سأتحقق مع فريق الطلبات من توفر موعد الخميس.','I’ll check Thursday availability with our orders team.')],
    ['team', sv('التسليم','Handoff'), sv('إحالة المحادثة إلى فريق الطلبات','Hand off to the orders team'),
      sv('ملاحظة داخلية','Internal note'), sv('ليان تفضّل الخميس. يلزم التحقق قبل تأكيد الموعد.','Layan prefers Thursday. Check availability before confirming.')],
    ['contacts', sv('مرحلة العميل','Customer stage'), sv('تحديث مرحلة المتابعة','Update the follow-up stage'),
      sv('سجل العميل','Customer record'), sv('بانتظار التحقق من الموعد.','Waiting for a delivery slot check.')],
    ['workflow', sv('الأتمتة','Routing'), sv('معاينة قاعدة الإسناد','Preview an assignment rule'),
      sv('معاينة التوجيه','Routing preview'), sv('الفريق: الطلبات. الإسناد حسب توفر الموظف وسعته.','Team: Orders. Assignment depends on staff availability and capacity.')],
    ['analytics', sv('التقرير','Report'), sv('نتيجة الحالة التجريبية','Example outcome'),
      sv('ملخص المحادثة','Conversation summary'), sv('محادثة واحدة أُسندت للفريق وتنتظر إجراءً.','One conversation assigned to the team and awaiting action.')]
  ];
  const result = player.querySelector('#journey-result');
  const play = player.querySelector('#journey-play');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let index = 0, timer, playing = false, visible = false;
  const switcher = viewSwitch(sv('خطوات المعاينة','Walkthrough steps'), steps.map((step, i) => ({
    id:'journey-step-'+i, text:step[1], selected:i===0,
    choose:() => { render(i); syncMotion(); }
  })), 'journey-tabs');
  player.querySelector('#journey-steps').replaceWith(switcher);

  function render(i) {
    index = i;
    const [symbol,,title,sender,body] = steps[i];
    for (const [position, control] of Array.from(switcher.children).entries()) {
      control.setAttribute('aria-pressed', String(position === i));
    }
    result.innerHTML = `<div data-motion-enter="rise"><h3>${icon(symbol)} ${title}</h3>
      ${messageBubble({direction:i === 0 ? 'in' : 'note', sender, body})}</div>`;
  }

  function schedule() {
    clearTimeout(timer);
    if (!playing || !visible || document.hidden || !root.isConnected || motion.matches) return;
    timer = setTimeout(() => {
      if (!root.isConnected || document.hidden || !visible || motion.matches) return;
      // A scroll can move the player before IntersectionObserver delivers its next entry.
      const bounds = player.getBoundingClientRect();
      if (bounds.bottom <= 0 || bounds.top >= innerHeight || bounds.right <= 0 || bounds.left >= innerWidth) return;
      render(index+1);
      if (index===steps.length-1) setPlaying(false);
      else schedule();
    }, 2600);
  }

  function setPlaying(value) {
    playing = value;
    play.textContent = value ? sv('إيقاف مؤقت','Pause') :
      index===steps.length-1 ? sv('إعادة العرض','Replay walkthrough') : sv('تشغيل العرض','Play walkthrough');
    schedule();
  }

  play.onclick = () => {
    if (motion.matches || !observer) {
      render((index+1)%steps.length);
      return;
    }
    if (!playing && index===steps.length-1) render(0);
    setPlaying(!playing);
  };
  player.querySelector('#journey-reset').onclick = () => {render(0); syncMotion();};
  function syncMotion() {
    setPlaying(false);
    if (motion.matches || !observer) play.textContent = sv('الخطوة التالية','Next step');
  }
  const observer = window.IntersectionObserver && new IntersectionObserver(entries => {
    visible = entries[entries.length-1].intersectionRatio >= .15;
    schedule();
  }, {threshold:[0,.15]});
  observer?.observe(player);
  document.addEventListener('visibilitychange', schedule);
  motion.addEventListener('change', syncMotion);
  window.addEventListener('pagehide', () => {syncMotion();}, {passive:true});
  render(0);
  syncMotion();
}

function marketingBento() {
  const features = [
    ['unified-inbox','chat'], ['ai-agents','people'], ['automation','layers'], ['crm','people'],
    ['channel-api','chat'], ['team-management','layers'], ['analytics','trend'], ['campaigns','trend']
  ];
  return `<div class="benefit-grid marketing-bento">${features.map(([id, diagram]) => {
    const solution = catalog.services.find(s => s.id===id);
    if (!solution) return '';
    return `<article class="benefit reveal" data-motion-bento>
      <div class="bento-art">${benefitGraphic(diagram)}${solutionStatus(solution)}</div>
      <h3><a href="/services/${esc(id)}">${esc(solution.name)} ${icon('arrow')}</a></h3>
      <p>${esc(solution.summary)}</p>
    </article>`;
  }).join('')}</div>`;
}

function platformPage() {
  publicShell(`<section class="marketing-masthead platform-masthead">
    ${intro(sv('منصة Labbily','Labbily platform'),sv('المحادثات والعملاء في مساحة واحدة','Conversations and customers in one workspace'),
      sv('راجع المحادثة وسجل العميل، وحدّد الفريق المسؤول والخطوة التالية.','Review the conversation and customer record, then assign an owner and next step.'))}
    ${conversationArtwork()}
    <div class="actions">${marketingAction('/#product-demo',sv('شاهد رحلة المنتج','Explore the walkthrough'))}</div>
  </section>
  <section class="section platform-catalog">
    <h2 data-motion-enter="rise">${sv('أدوات مساحة العمل','Workspace tools')}</h2>
    ${marketingBento()}
    <p class="notice">${tr("تتطلب القنوات الخارجية تفويض الحساب والتحقق من الاتصال قبل التشغيل.")}</p>
    <p>${tr("مشروعات الخدمات")} · ${tr("مراحل ومخرجات ومراجعة واعتماد التسليم.")}</p>
    ${marketingAction('/services',tr("اكتشف الحلول"))}
  </section>`);
}

function pricingPage() {
  const scope = [
    ['team',sv('الفريق والقنوات','Team and channels'),tr("عدد المستخدمين وأرقام القنوات والخدمات.")],
    ['messages',sv('حجم التشغيل','Operating volume'),tr("حجم المحادثات وساعات التشغيل المطلوبة.")],
    ['integrations',sv('الإعداد والربط','Setup and integrations'),tr("إعداد الحسابات والتكاملات المطلوبة.")]
  ];
  publicShell(`<section class="marketing-masthead">${intro(tr("عرض السعر"),tr("نطاق يناسب احتياجك."),tr("يتحدد النطاق وفق عدد المستخدمين والقنوات واحتياجات الربط."))}
    <div class="actions">${marketingAction('/request',tr("طلب عرض سعر"))}</div></section>
    <section class="section"><h2>${tr("ما الذي يحدد العرض؟")}</h2>
    <div class="marketing-scope">${scope.map(([symbol,title,body]) => uiCard(
      `${icon(symbol)}<h3>${title}</h3><p>${body}</p>`)).join('')}</div></section>
    <section class="section pricing-plans">
      <h2>${sv('باقات التجربة','Trial plans')}</h2>
      <div id="published-plans" aria-busy="true"></div>
    </section>`);
  const outlet = document.querySelector('#published-plans');
  async function load() {
    outlet.setAttribute('aria-busy','true');
    outlet.replaceChildren(loadingStatus(sv('جارٍ تحميل الباقات…','Loading plans…'),'loading-inline'));
    try {
      const {plans, signup_enabled: signup} = await api('/public/plans');
      outlet.innerHTML = plans.length ? `<p>${sv('هذه الباقات للتجربة. التحصيل المالي غير مفعّل.','These plans are for trial use. Payment collection is disabled.')}</p>
        <div class="marketing-scope">${plans.map(planCard).join('')}</div>
        ${signup ? marketingAction('/signup',sv('إنشاء مساحة عمل','Create a workspace')) : ''}` :
        `<p>${sv('لا توجد باقات تجربة منشورة حاليًا. يمكنك طلب عرض يناسب فريقك.','There are currently no published trial plans. Request a quote for your team.')}</p>`;
    } catch {
      outlet.innerHTML = errorState(sv('تعذّر تحميل الباقات. يمكنك طلب عرض سعر.','Plans could not load. You can request a quote.'),
        button('retry-plans',tr("إعادة المحاولة"),'outline'));
      outlet.querySelector('#retry-plans').onclick = load;
    } finally {
      outlet.removeAttribute('aria-busy');
    }
  }
  load();
}

function planCard(plan) {
  const count = new Intl.NumberFormat(LANG);
  const money = new Intl.NumberFormat(LANG,{style:'currency',currency:plan.currency});
  // The existing plan editor stores hundredths (100 = 1).
  return uiCard(`<h3>${esc(plan.name)}</h3><p class="plan-price"><bdi>${esc(money.format(plan.monthly_amount_minor/100))}</bdi>
    <small>${sv('شهريًا','per month')}</small></p>
    <ul class="clean">
      <li>${count.format(plan.limits.seats)} ${sv('مستخدم','seats')}</li>
      <li>${count.format(plan.limits.channels)} ${sv('قنوات','channels')}</li>
      <li>${count.format(plan.message_limit)} ${sv('رسالة صادرة شهريًا','outbound messages per month')}</li>
    </ul>`);
}
