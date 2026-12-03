'use strict';

const onboardingDraftPath = '/v2/workspace-setup/draft';
const onboardingStages = [
  ['country',sv('بيانات الشركة','Company details')],
  ['activity',sv('النشاط التجاري','Business activity')],
  ['team_size',sv('حجم الفريق','Team size')],
  ['channels',sv('قنوات التواصل','Communication channels')],
  ['goals',sv('الأهداف','Goals')],
  ['job_title',sv('استكمال الملف الشخصي','Complete your profile')]
];

function onboardingChoices(name, label, choices, selected, multiple=false) {
  const values = multiple ? selected : [selected];
  return `<fieldset class="onboarding-options"><legend>${label}</legend><div>
    ${choices.map(([value,text]) => `<label class="card onboarding-choice">
      <input type="${multiple?'checkbox':'radio'}" name="${name}" value="${value}" ${values.includes(value)?'checked':''}
        ${multiple?'':'required'}><bdi dir="${/^\d/.test(text)?'ltr':'auto'}">${text}</bdi></label>`).join('')}
  </div></fieldset>`;
}

function onboardingFields(step, draft, account) {
  switch (step) {
    case 0: return `<p>${sv('الشركة المسجّلة','Registered company')} · <strong>${esc(account.company)}</strong></p>`+
      field('country',sv('الدولة','Country'),'text',draft.country);
    case 1: return field('activity',sv('وصف موجز للنشاط','Brief business description'),'text',draft.activity);
    case 2: return onboardingChoices('team_size',sv('كم شخصًا سيستخدم المساحة؟','How many people will use the workspace?'),
      [['1',sv('فرد واحد','Just me')],['2-10','2–10'],['11-50','11–50'],['51+','51+']],draft.team_size);
    case 3: return onboardingChoices('channels',sv('ما القنوات التي ترغب في إعدادها؟','Which channels would you like to set up?'),
      [['whatsapp','WhatsApp'],['instagram','Instagram'],['messenger','Messenger'],['later',sv('أقرر لاحقًا','Decide later')]],draft.channels,true);
    case 4: return onboardingChoices('goals',sv('اختر أهداف شركتك','Choose your company goals'),
      [['support',sv('تنظيم المحادثات','Organize conversations')],['crm',sv('متابعة العملاء','Track customers')],
       ['ai',sv('تجهيز مساعد ذكي','Set up an AI assistant')],['automation',sv('أتمتة العمل','Automate work')]],draft.goals,true);
    case 5: return `<p><strong>${esc(account.name)}</strong><br><bdi>${esc(account.email)}</bdi></p>`+
      field('job_title',sv('دورك في الشركة','Your role at the company'),'text',draft.job_title);
  }
}

function mountOnboarding(outlet, account, onSaved) {
  let draft = account.draft;
  let step = draft.step;
  function render(focus=false) {
    if (step===onboardingStages.length) {
      outlet.innerHTML = `<h2>${sv('اكتملت تهيئة الملف','Your setup profile is complete')}</h2>
        ${button('edit-onboarding',sv('مراجعة الإجابات','Review answers'),'outline')}`;
      outlet.querySelector('button').onclick = () => {step=0;render(true);};
    } else {
      const [name,label] = onboardingStages[step];
      const numbers = new Intl.NumberFormat(LANG);
      outlet.innerHTML = `<label class="field">${sv('تقدم التهيئة','Setup progress')}
        <bdi>${numbers.format(step+1)} / ${numbers.format(onboardingStages.length)}</bdi>
        <progress max="${onboardingStages.length}" value="${step+1}"></progress></label>
        <h2 tabindex="-1">${label}</h2>
        <form id="onboarding-form">${errorBox}${onboardingFields(step,draft,account)}
          <div class="actions">
            ${step ? button('onboarding-back',sv('السابق','Back'),'outline') : ''}
            ${button('onboarding-save',sv('حفظ المسودة','Save draft'),'outline')}
            ${button('onboarding-next',step===5?sv('إكمال التهيئة','Finish setup'):sv('حفظ ومتابعة','Save and continue'),'',{type:'submit'})}
          </div>
        </form>`;
      const form=outlet.querySelector('form');
      const input=form.elements.namedItem(name);
      if (input instanceof HTMLInputElement && input.type==='text') input.maxLength=name==='activity'?120:80;
      const multiple=['goals','channels'].includes(name);
      form.onchange=event=>{
        if (name!=='channels' || !event.target.checked) return;
        for (const choice of form.querySelectorAll('[name=channels]:checked')) {
          if (choice!==event.target && [choice.value,event.target.value].includes('later')) choice.checked=false;
        }
      };
      async function save(position) {
        if (form.getAttribute('aria-busy')==='true') return;
        const values=new FormData(form).getAll(name);
        const value=multiple?values:String(values[0]||'').trim();
        const error=form.querySelector('[role=alert]');
        error.textContent='';
        if (position>step && !value.length) {
          error.textContent=sv('أكمل هذا الحقل للمتابعة.','Complete this field to continue.');
          form.querySelector(`[name="${name}"]`).focus();
          return;
        }
        const active=document.activeElement;
        const controls=[...form.elements].filter(el=>!el.disabled);
        form.setAttribute('aria-busy','true');
        controls.forEach(el=>el.disabled=true);
        try {
          draft=await send(onboardingDraftPath,'PUT',{...draft,[name]:value,step:position});
          if (!form.isConnected) return;
          onSaved(draft);
          if (step===position) toast(sv('حُفظت المسودة','Draft saved'));
          else {step=position;render(true);}
        } catch (err) {
          error.textContent=err.status===409 ?
            sv('حُفظ تقدم أحدث في تبويب آخر. أعد فتح قائمة الإعداد لمتابعته.','A newer draft exists in another tab. Reopen Getting started to resume it.') :
            sv('تعذر حفظ المسودة. حاول مجددًا.','Could not save your draft. Try again.');
        } finally {
          form.removeAttribute('aria-busy');
          controls.forEach(el=>el.disabled=false);
          if (form.isConnected && controls.includes(active) && document.activeElement===document.body) active.focus();
        }
      }
      form.onsubmit=event=>{event.preventDefault();save(step+1);};
      form.querySelector('#onboarding-save').onclick=()=>save(step);
      const back=form.querySelector('#onboarding-back');
      if (back) back.onclick=()=>save(step-1);
    }
    if (focus) {
      const heading=outlet.querySelector('h2');
      heading.tabIndex=-1;
      heading.focus();
    }
  }
  render();
}
