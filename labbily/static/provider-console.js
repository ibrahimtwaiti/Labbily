'use strict';
const integrationLabels={
 META_APPROVAL_REFERENCE:['مرجع أدلة مراجعة Meta واعتماد الإطلاق','Meta review and owner launch evidence reference'],META_APPROVED_SERVICES:['الخدمات المعتمدة مفصولة بفاصلة','Approved services, comma separated'],LABBILY_SIGNUP_APPROVAL_REFERENCE:['مرجع اعتماد المالك لفتح التسجيل','Owner signup approval reference'],LABBILY_SIGNUP_TERMS_VERSION:['إصدار شروط التسجيل المعتمد','Approved signup terms version'],
 LABBILY_EMAIL_MODE:['وسيلة البريد: disabled أو smtp أو local للاختبار','Email: disabled, smtp or local for development'],LABBILY_EMAIL_ORIGIN:['عنوان روابط التحقق بالبريد','Verification link origin'],LABBILY_SMTP_HOST:['خادم SMTP','SMTP host'],LABBILY_SMTP_PORT:['منفذ SMTP','SMTP port'],LABBILY_SMTP_FROM:['عنوان مرسل البريد','Sender email'],LABBILY_SMTP_USER:['مستخدم SMTP','SMTP user'],LABBILY_SMTP_PASSWORD:['كلمة مرور SMTP','SMTP password'],META_CATALOG_CONFIG_ID:['معرف تفويض الكتالوج','Catalog configuration ID'],META_LEADS_CONFIG_ID:['معرف تفويض Lead Ads','Lead Ads configuration ID'],META_MARKETING_CONFIG_ID:['معرف تفويض التقارير الإعلانية','Marketing configuration ID'],META_MARKETING_API_VERSION:['إصدار Marketing API: v25.0','Marketing API version: v25.0'],
 LABBILY_SELF_SIGNUP_MODE:["التسجيل الذاتي: disabled أو test أو enabled بعد الاعتماد","Self signup: disabled, test or enabled after review"],META_FACEBOOK_CONFIG_ID:["معرف إعداد Facebook Login for Business","Facebook Login for Business configuration ID"],
 META_APP_ID:["معرف تطبيق Meta","Meta app ID"],META_SIGNUP_CONFIG_ID:["معرف إعداد Embedded Signup","Embedded Signup configuration ID"],META_GRAPH_VERSION:["إصدار Graph المراجع: v25.0 أو v26.0","Reviewed Graph version: v25.0 or v26.0"],META_SIGNUP_MODE:["وضع الربط: disabled أو test أو enabled بعد الاعتماد","Signup mode: disabled, test or enabled after review"],META_TEST_TENANTS:["معرفات شركات الاختبار مفصولة بفاصلة","Test workspace IDs, comma separated"],META_SYSTEM_USER_TOKEN:["رمز مستخدم النظام لفحص التفويض","System user token for authorization inspection"],
 LABBILY_EMBEDDING_MODEL:['نموذج تضمين المعرفة المعتمد','Approved embeddings model'],LABBILY_OPENAI_INPUT_USD:['سعر الإدخال لكل مليون رمز USD','Input USD per million tokens'],LABBILY_OPENAI_OUTPUT_USD:['سعر الإخراج لكل مليون رمز USD','Output USD per million tokens'],LABBILY_EMBEDDING_INPUT_USD:['سعر التضمين لكل مليون رمز USD','Embedding USD per million tokens'],
 LABBILY_OPENAI_KEY:['مفتاح OpenAI للمؤسسات المصرح لها','OpenAI key for approved workspaces'],LABBILY_OPENAI_MODEL:['نموذج الردود المعتمد','Approved Responses model'],
 META_APP_SECRET:['سر تطبيق واتساب','WhatsApp app secret'],META_VERIFY_TOKEN:['رمز التحقق من استقبال الأحداث','Webhook verification token'],
 INSTAGRAM_APP_ID:['معرف تطبيق إنستغرام','Instagram app ID'],INSTAGRAM_APP_SECRET:['سر تطبيق إنستغرام','Instagram app secret'],
 LABBILY_OAUTH_ORIGIN:['عنوان المنصة المعتمد للعودة بعد التفويض','Approved platform callback origin'],
 LABBILY_MEDIA_ENDPOINT:['عنوان مخزن الملفات الخاص','Private storage endpoint'],LABBILY_MEDIA_BUCKET:['اسم مخزن الملفات','Media bucket name'],
 LABBILY_MEDIA_ACCESS_KEY_ID:['مفتاح الوصول إلى مخزن الملفات','Storage access key'],LABBILY_MEDIA_SECRET_ACCESS_KEY:['سر مخزن الملفات','Storage secret key'],
 LABBILY_MEDIA_UPLOAD_ORIGINS:['عناوين المنصة المسموح لها بالرفع، مفصولة بفاصلة','Origins allowed to upload, comma separated']};
const providerLaunchFields=new Set(['LABBILY_SELF_SIGNUP_MODE','LABBILY_SIGNUP_APPROVAL_REFERENCE','LABBILY_SIGNUP_TERMS_VERSION','META_SIGNUP_MODE','META_TEST_TENANTS','META_APPROVAL_REFERENCE','META_APPROVED_SERVICES']);
const providerConfigGroups={
 launch:[sv('إعدادات الإطلاق وإتاحة الميزات','Launch settings and feature flags'),key=>providerLaunchFields.has(key)],
 ai:[sv('نماذج OpenAI والتسعير','OpenAI models and rates'),key=>key.startsWith('LABBILY_OPENAI_')||key.startsWith('LABBILY_EMBEDDING_')],
 email:[sv('إعدادات البريد','Email settings'),key=>key.startsWith('LABBILY_EMAIL_')||key.startsWith('LABBILY_SMTP_')],
 storage:[sv('تخزين الملفات','File storage'),key=>key.startsWith('LABBILY_MEDIA_')],
 apps:[sv('تطبيقات المنصات','Platform applications'),key=>key.startsWith('INSTAGRAM_')||key==='LABBILY_OAUTH_ORIGIN'||(key.startsWith('META_')&&!providerLaunchFields.has(key))]
};
const providerModeOptions=[['disabled',sv('معطل','Disabled')],['test',sv('اختبار','Test')],['enabled',sv('بعد الاعتماد','After approval')]];
let providerWorkspace='';

async function providerIntegrationsView(main){
 const [r,tenants,visibility]=await Promise.all([api('/admin/integrations'),api('/admin/tenants'),api('/admin/channel-visibility')]);
 r.visibility=visibility;
 const query=new URLSearchParams(location.search);
 const workspace=query.get('workspace');
 providerWorkspace=tenants.some(t=>t.id===workspace)?workspace:'';
 renderProviderIntegrations(main,r,tenants);
 if(providerWorkspace&&query.get('section')==='diagnostics')await providerDiagnostics();
}
// Which companies see Meta direct and Zernio. Changes stay in a draft until Save; Save sends only changed providers.
function providerVisibility(card,r,tenants){
 const saved=r.visibility, draft=r.visibilityDraft||=structuredClone(saved);
 const modes=[['all',sv('كل الشركات','All companies')],['selected',sv('شركات محددة','Selected companies')],['none',sv('لا أحد','No companies')]];
 const providers=[
  ['meta',sv('ربط Meta المباشر (واتساب، إنستغرام، ماسنجر)','Direct Meta connection (WhatsApp, Instagram, Messenger)'),['whatsapp','instagram','messenger'],sv('الربط الأصلي قبل المزوّد. إخفاؤه يمنع الربط الجديد فقط؛ تبقى الحسابات المرتبطة تعمل، وتبقى قنوات المزوّد ظاهرة.','The original connection from before the provider. Hiding it blocks new connections only; linked accounts keep working and provider channels stay visible.')],
  ['zernio',sv('قنوات المزوّد Zernio (تشمل واتساب وإنستغرام)','Provider channels via Zernio (including WhatsApp and Instagram)'),['whatsapp','instagram','x'],saved.zernio.available?sv('محاكاة محلية · لا ربط خارجي ولا خصم.','Local simulation · no external connection or charges.'):sv('متاح في المحاكاة المحلية فقط.','Available in the local simulation only.')]];
 card.innerHTML='<header><h2 id="visibility-title">'+sv('ظهور القنوات','Channel visibility')+'</h2><p>'+sv('اختر الشركات التي ترى كل مزوّد في صفحة القنوات.','Choose which companies see each provider on their channels page.')+'</p></header>'+
  providers.map(([id,name,logos,note])=>'<div class="visibility-row" data-visibility="'+id+'"><div class="visibility-provider"><span class="visibility-logos">'+logos.map(channelLogo).join('')+'</span><div><b>'+name+'</b><small>'+note+'</small></div></div></div>').join('')+
  '<div class="visibility-actions">'+button('visibility-save',sv('حفظ الظهور','Save visibility'))+'</div>';
 for(const [id] of providers){
  const row=card.querySelector('[data-visibility='+id+']'),locked=id==='zernio'&&!saved.zernio.available;
  const choices=viewSwitch(sv('الشركات','Companies'),modes.map(([mode,text])=>({id:'vis-'+id+'-'+mode,text,selected:draft[id].mode===mode,
   choose:()=>{draft[id].mode=mode;providerVisibility(card,r,tenants);card.querySelector('#vis-'+id+'-'+mode).focus()}})));
  if(locked)for(const b of choices.querySelectorAll('button'))b.disabled=true;
  row.append(choices);
  if(draft[id].mode!=='selected'||locked)continue;
  const list=document.createElement('fieldset');list.className='visibility-tenants';
  list.innerHTML='<legend class="visually-hidden">'+sv('الشركات المحددة','Selected companies')+'</legend>'+
   (tenants.length>8?'<input type="search" class="search" aria-label="'+sv('بحث في الشركات','Search companies')+'" placeholder="'+sv('ابحث عن شركة…','Search companies…')+'">':'')+
   '<div>'+tenants.map(x=>'<label class="check"><input type="checkbox" value="'+esc(x.id)+'"'+(draft[id].tenants.includes(x.id)?' checked':'')+'><span>'+esc(x.name)+'</span></label>').join('')+'</div>'+
   (draft[id].tenants.length?'':'<p class="micro">'+sv('لن ترى أي شركة هذا المزوّد حتى تختار واحدة.','No company sees this provider until you choose one.')+'</p>');
  list.onchange=e=>{if(e.target.type!=='checkbox')return;const v=e.target.value;draft[id].tenants=e.target.checked?[...new Set([...draft[id].tenants,v])]:draft[id].tenants.filter(x=>x!==v)};
  const search=list.querySelector('[type=search]');
  if(search)search.oninput=()=>{const q=search.value.trim().toLowerCase();for(const l of list.querySelectorAll('label'))l.hidden=!!q&&!l.textContent.toLowerCase().includes(q)};
  row.append(list);
 }
 const save=card.querySelector('#visibility-save');
 save.onclick=async()=>{
  const same=id=>draft[id].mode===saved[id].mode&&(draft[id].mode!=='selected'||[...draft[id].tenants].sort().join()===[...saved[id].tenants].sort().join());
  const body={};for(const id of ['meta','zernio'])if(!same(id)&&!(id==='zernio'&&!saved.zernio.available))body[id]={mode:draft[id].mode,tenants:draft[id].mode==='selected'?draft[id].tenants:[]};
  if(!Object.keys(body).length){toast(sv('لا تغييرات للحفظ.','No changes to save.'));return}
  save.disabled=true;
  try{r.visibility=await send('/admin/channel-visibility','PUT',body);delete r.visibilityDraft;toast(sv('حُفظ الظهور.','Visibility saved.'));if(card.isConnected){providerVisibility(card,r,tenants);card.querySelector('#visibility-save').focus()}}
  catch(e){save.disabled=false;toast(serviceError(e),'error')}
 };
}
function renderProviderIntegrations(main,r,tenants){
 const list=r.accounts.filter(a=>!providerWorkspace||a.tenant_id===providerWorkspace);
 const verified=r.accounts.filter(a=>a.state==='verified').length;
 main.innerHTML=heading(sv('مركز الربط والمنصات','Integrations center'),sv('أضف الحسابات، اربطها بالشركات، واختبر اتصالها من مكان واحد.','Add accounts, assign workspaces and check connections in one place.'),button('integration-add',sv('إضافة حساب منصة','Add platform account')))+
 '<section class="card visibility-card" aria-labelledby="visibility-title"></section>'+
 `<div class="service-kpis"><div><strong>${r.accounts.length}</strong><span>${sv('الحسابات المسجلة','Registered accounts')}</span></div><div><strong>${verified}</strong><span>${sv('اجتازت فحص الوصول','Access verified')}</span></div><div><strong>${r.accounts.length-verified}</strong><span>${sv('تحتاج إعدادًا أو مراجعة','Need setup or review')}</span></div></div>
 ${!r.vault_ready?alertBox({tone:'warning',body:sv('خزنة الأسرار لم تُهيأ بعد. لن تُحفظ أي مفاتيح دون تشفير.','Secret vault is not initialized. Credentials will not be stored without encryption.')}):''}
 <div class="service-toolbar">${select('workspace_filter',sv('مساحة الشركة','Customer workspace'),[['',sv('كل الشركات','All workspaces')],...tenants.map(t=>[t.id,t.name])],providerWorkspace)}${button('integration-apps',sv('إعداد تطبيقات المنصات','Platform applications'),'light')}${button('integration-storage',providerConfigGroups.storage[0],'light')}${button('integration-media-verify',sv('التحقق من تخزين الملفات','Verify file storage'),'light')}${button('integration-ai',providerConfigGroups.ai[0],'light')}${button('integration-email',providerConfigGroups.email[0],'light')}${button('integration-launch',providerConfigGroups.launch[0],'light')}${button('integration-workspace',sv('إعدادات الشركة والتشغيل','Workspace operations'),'light')}${button('integration-diagnostics',sv('التشخيص والجاهزية','Diagnostics and readiness'),'light')}${button('integration-refresh',sv('تحديث الحالة','Refresh'),'light')}</div>
 <div class="service-accounts">${['whatsapp','instagram','messenger','tiktok','snapchat'].map(c=>`<article class="card"><span class="service-channel">${c}</span><h2>${r.accounts.filter(a=>a.channel===c).length} ${sv('حساب','accounts')}</h2><p>${c==='tiktok'?sv('التفعيل مشروط باعتماد Business Messaging.','Requires Business Messaging approval.'):c==='snapchat'?sv('ملف عام وإحصاءات؛ لا رسائل دعم خاصة.','Public profile and metrics; no customer DMs.'):sv('بيانات اعتماد، فحص وصول، ثم اختبار حي.','Credentials, access check, then live verification.')}</p></article>`).join('')}</div>
 ${list.length?table([sv('الحساب والشركة','Account and workspace'),sv('الحالة','Status'),sv('بيانات الاعتماد','Credentials'),sv('آخر نشاط','Last activity'),sv('الإدارة','Manage')],list.map(a=>`<tr><td><b>${esc(a.label)}</b><small>${esc(a.workspace_name)} · ${esc(a.channel)}</small></td><td>${ss(a.state)}</td><td>${a.credentials_configured?sv('محفوظة ومشفرة','Stored encrypted'):sv('تحتاج ربطًا','Setup required')}</td><td><small>${sv('وارد','Inbound')}: ${a.last_inbound_at?date(a.last_inbound_at):'—'}</small><small>${sv('صادر','Outbound')}: ${a.last_outbound_at?date(a.last_outbound_at):'—'}</small></td><td><button class="light small" data-integration="${a.id}">${sv('إدارة الربط','Manage connection')}</button></td></tr>`)):empty(sv('لا توجد حسابات في هذا العرض','No accounts in this view'),sv('أنشئ مساحة الشركة ثم أضف حساب المنصة واربطه بها.','Create a workspace, then add its platform account.'))}
 <section class="card"><h2>${sv('كيف يعمل الربط؟','Connection steps')}</h2><ol><li>${sv('اضبط تطبيقات المنصات مرة واحدة، واحفظ أسرارها داخل اللوحة.','Configure platform applications once and save their credentials here.')}</li><li>${sv('أضف حسابًا وحدد الشركة المالكة له.','Add an account and choose its owning workspace.')}</li><li>${sv('احفظ رمز الوصول أو ابدأ تفويض إنستغرام، ثم افحص الاتصال.','Save an access token or authorize Instagram, then check access.')}</li><li>${sv('أكمل موافقة المنصة واشتراك الأحداث، ثم تحقق من الوارد والصادر.','Complete platform approval and event subscriptions, then verify inbound and outbound traffic.')}</li></ol><p class="micro">${sv('حفظ الإعدادات يطبقها على الخادم مباشرة. تبقى موافقات Meta وTikTok وSnap في بواباتها الرسمية.','Saved settings apply on the server immediately. Platform approvals remain in the official Meta, TikTok and Snap portals.')}</p></section>
 <section id="integration-diagnostics-panel" aria-live="polite"></section><h2>${sv('آخر عمليات الإدارة','Recent administration activity')}</h2>${r.audit.length?table([sv('الإجراء','Action'),sv('التاريخ','Date')],r.audit.map(e=>`<tr><td>${esc(e.action.replace('provider.integration.',''))}</td><td>${date(e.created_at)}</td></tr>`)):empty(sv('لا توجد عمليات مسجلة بعد','No activity yet'))}`;
 main.querySelector('[name=workspace_filter]').onchange=e=>{
  providerWorkspace=e.target.value;
  const url=new URL(location.href);
  if(providerWorkspace)url.searchParams.set('workspace',providerWorkspace);
  else url.searchParams.delete('workspace');
  url.searchParams.delete('section');
  history.replaceState(history.state,'',url);
  renderProviderIntegrations(main,r,tenants);
  main.querySelector('[name=workspace_filter]').focus();
 };
 if(Array.isArray(r.simulations)&&providerWorkspace){
   const workspace=providerWorkspace,enabled=r.simulations.includes(workspace);
   const toggle=document.createElement('button');
   toggle.type='button';toggle.className='outline';toggle.dataset.simulationToggle='';
   toggle.textContent=enabled?sv('إيقاف محاكاة Zernio','Pause Zernio simulation'):sv('تفعيل محاكاة Zernio','Enable Zernio simulation');
   toggle.onclick=async()=>{
     const name=tenants.find(t=>t.id===workspace)?.name;
     if(!await confirmDialog({title:toggle.textContent,body:name+' · '+sv('تجربة محلية دون ربط خارجي أو خصم.','Local only. No external connection or charges.'),
       confirm:toggle.textContent,cancel:sv('إلغاء','Cancel')}))return;
     if(!toggle.isConnected||providerWorkspace!==workspace||toggle.disabled)return;
     toggle.disabled=true;
     try{
       await send('/admin/workspaces/'+encodeURIComponent(workspace)+'/zernio','PUT',{enabled:!enabled});
       r.simulations=enabled?r.simulations.filter(x=>x!==workspace):[...r.simulations,workspace];
       if(toggle.isConnected&&workspace===providerWorkspace){
         renderProviderIntegrations(main,r,tenants);main.querySelector('[data-simulation-toggle]')?.focus();
       }
     }catch(e){toggle.disabled=false;toast(serviceError(e),'error')}
   };
   main.querySelector('#integration-workspace').after(toggle);
 }
 if(r.visibility)providerVisibility(main.querySelector('.visibility-card'),r,tenants);
 main.querySelector('#integration-refresh').onclick=()=>withLoading(()=>providerIntegrationsView(main));
 main.querySelector('#integration-workspace').onclick=()=>providerWorkspaceSettings();
 main.querySelector('#integration-diagnostics').onclick=()=>providerDiagnostics();
 main.querySelector('#integration-media-verify').onclick=e=>providerMediaVerify(e.currentTarget);
 for(const [group,[title,include]] of Object.entries(providerConfigGroups)){
  main.querySelector('#integration-'+group).onclick=()=>editProviderConfiguration(title,r.configuration.filter(f=>include(f.key)),group);
 }
 main.querySelector('#integration-add').onclick=()=>{if(!tenants.length){toast(sv('أنشئ مساحة شركة من قسم الشركات أولًا.','Create a customer workspace first.'));return}modal(sv('إضافة حساب منصة','Add platform account'),select('tenant_id',sv('الشركة المالكة','Owning workspace'),tenants.map(t=>[t.id,t.name]))+select('channel',sv('المنصة','Platform'),['whatsapp','instagram','tiktok','snapchat'])+field('label',sv('اسم الحساب','Account name'))+field('provider_id',sv('معرف الحساب الرسمي لدى المنصة','Official platform account ID'))+field('api_version',sv('إصدار الربط المعتمد لحسابك','API version approved for your account'))+secretField('access_token',sv('رمز الوصول، أو اتركه لتفويض إنستغرام','Access token, or leave for Instagram authorization')),async d=>{const a=await send('/admin/workspaces/'+d.tenant_id+'/integrations','POST',d);if(d.access_token)await send('/admin/workspaces/'+d.tenant_id+'/integrations/'+a.id,'PATCH',d)})};
 wireRows('data-integration',id=>{const a=r.accounts.find(a=>a.id===id);const path='/admin/workspaces/'+a.tenant_id+'/integrations/'+id;modal(sv('إدارة الربط','Manage connection')+' · '+a.label,`<p class="full">${esc(a.workspace_name)} · ${esc(a.channel)} · ${esc(a.provider_id)}<br>${sv('عنوان استقبال الأحداث','Event callback')}: <span class="service-code">${esc(location.origin+'/api/webhooks/v2/'+a.channel)}</span></p>`+field('label',sv('اسم الحساب','Account name'),'text',a.label)+field('api_version',sv('إصدار الربط','API version'),'text',a.api_version)+select('ai_paused',sv('تشغيل الذكاء لهذه القناة','AI on this channel'),[['false',sv('حسب سياسة الشركة','Use workspace policy')],['true',sv('إيقاف إجباري','Force pause')]],String(Boolean(a.ai_paused)))+secretField('access_token',sv('استبدال رمز الوصول','Replace access token'))+select('action',sv('الإجراء','Action'),[['save',sv('حفظ الإعدادات','Save settings')],['check',sv('حفظ وفحص الاتصال','Save and check access')],...(a.channel==='instagram'?[['authorize',sv('تفويض الحساب رسميًا','Authorize account')],['refresh',sv('تجديد التفويض','Refresh authorization')]]:[]),...(a.channel==='whatsapp'?[['templates',sv('مزامنة القوالب','Sync templates')]]:[]),...(a.channel==='snapchat'?[['snap-sync',sv('مزامنة الملف والإحصاءات','Sync profile and metrics')]]:[]),['approval',sv('توثيق موافقة المنصة','Record platform approval')],['disconnect',sv('فصل الحساب وإزالة الرمز','Disconnect and remove token')]])+field('business_account_id',sv('معرف حساب أعمال واتساب لمزامنة القوالب','WhatsApp business account ID for templates'),'text','',false)+area('reference',sv('مرجع موافقة المنصة دون أسرار','Platform approval evidence, no secrets'),a.approval_reference||'',false),async d=>{await send(path,'PATCH',{...d,ai_paused:d.ai_paused==='true'});if(d.action!=='save'){const result=await send(path+'/'+d.action,'POST',d);if(result.authorization_url){location.assign(result.authorization_url);return}if(result.asset_verified)toast(sv('اجتاز الحساب فحص الوصول. يلزم إثبات المراسلة الحية.','Account access verified. Live messaging evidence is still required.'))}})});
}

function editProviderConfiguration(title,fields,group){
 const retain=sv('احتفظ بالإعداد الحالي','Keep current setting');
 const clearable=key=>key.endsWith('_USD');
 const intro=sv('حقول المفاتيح تقبل الاستبدال. ترك الحقل فارغًا يحفظ القيمة المخزنة.','Key fields accept replacements. A blank field preserves the stored value.');
 const notes=group==='ai'?sv('أدخل سعرًا بالدولار لكل مليون رمز. مسح السعر يجعل تقديرات الاستخدام اللاحق غير متاحة.','Enter USD per million tokens. Clearing a rate makes future estimates unavailable.'):
  group==='launch'?sv('تطبق المنصة أوضاع الإطلاق وفق متطلبات الاعتماد وقائمة شركات الاختبار.','Launch modes use the existing approval requirements and test workspace list.'):'';
 const controls=fields.map(f=>{
  const label=sv(...(integrationLabels[f.key]||[f.label,f.label]))+' · '+(f.configured?sv('مُعد','Configured'):sv('غير مُعد','Not configured'));
  if(f.type==='secret')return secretField(f.key,label);
  if(f.key==='META_SIGNUP_MODE'||f.key==='LABBILY_SELF_SIGNUP_MODE')
   return select(f.key,label,[['',retain],...providerModeOptions],f.value);
  if(f.key==='LABBILY_EMAIL_MODE')
   return select(f.key,label,[['',retain],['disabled',sv('معطل','Disabled')],['smtp','SMTP'],['local',sv('محلي للتطوير','Local development')]],f.value);
  return field(f.key,label,'text',f.value,false);
 }).join('');
 const savedRates=fields.filter(f=>f.configured&&clearable(f.key));
 const rates=group==='ai'&&savedRates.length?disclosure(sv('إزالة الأسعار المخزنة','Remove stored rates'),
  savedRates.map(f=>select('clear_'+f.key,sv(...integrationLabels[f.key]),
   [['keep',retain],['clear',sv('مسح السعر عند الحفظ','Clear rate on save')]],'keep')).join(''),'full'):'';
 modal(title,'<p class="full">'+intro+'</p>'+(notes?'<p class="full">'+notes+'</p>':'')+controls+rates,async d=>{
  const clear_prices=savedRates.filter(f=>d['clear_'+f.key]==='clear').map(f=>f.key);
  const values=Object.fromEntries(fields.filter(f=>d[f.key]&&d[f.key]!==f.value&&!clear_prices.includes(f.key))
   .map(f=>[f.key,d[f.key]]));
  if(Object.keys(values).length||clear_prices.length){
   try{await send('/admin/integrations/configuration','PUT',{values,clear_prices})}
   catch(error){throw Error(serviceError(error))}
  }
 });
}

function providerScope(){
 if(!providerWorkspace){toast(sv('اختر شركة محددة أولًا.','Select a workspace first.'));return null}
 return '/admin/workspaces/'+providerWorkspace;
}
async function providerWorkspaceSettings(){
 const path=providerScope();if(!path)return;
 try{
 const [c,agents,ret]=await Promise.all([api(path+'/integration-settings'),api(path+'/integration-agents'),api(path+'/retention')]);
 if(currentView!=='integrations'||path!=='/admin/workspaces/'+providerWorkspace)return;
 const days=[['الاثنين','Monday'],['الثلاثاء','Tuesday'],['الأربعاء','Wednesday'],['الخميس','Thursday'],['الجمعة','Friday'],['السبت','Saturday'],['الأحد','Sunday']];
 const checks=(name,items,selected)=>`<div class="full provider-checks">${items.map(([id,label])=>`<label><input type="checkbox" name="${name}" value="${esc(String(id))}" ${selected.includes(id)?'checked':''}> ${esc(label)}</label>`).join('')}</div>`;
 modal(sv('إعدادات الشركة والتشغيل','Workspace operations'),
 select('sending_paused',sv('الإرسال','Sending'),[['false',sv('متاح للقنوات التي اجتازت الفحص','Enabled for verified channels')],['true',sv('إيقاف مؤقت مع استمرار الاستقبال','Paused; incoming events retained')]],String(c.sending_paused))+
 field('start_hour',sv('بداية الدوام بتوقيت المؤسسة','Start hour, organization time'),'number',c.start_hour)+field('end_hour',sv('نهاية الدوام بتوقيت المؤسسة','End hour, organization time'),'number',c.end_hour)+field('sla_minutes',sv('هدف الرد بالدقائق','Response target in minutes'),'number',c.sla_minutes)+field('max_active',sv('سعة الموظف','Agent capacity'),'number',c.max_active)+
 `<h3 class="full">${sv('أيام العمل','Working days')}</h3>`+checks('workday',days.map((d,i)=>[i,sv(...d)]),c.workdays)+
 area('holidays',sv('الإجازات: تاريخ YYYY-MM-DD في كل سطر','Holidays: one YYYY-MM-DD date per line'),c.holidays.join('\n'),false)+
 `<h3 class="full">${sv('الموظفون المتاحون للتوزيع','Agents available for assignment')}</h3><p class="full micro">${sv('عدم اختيار موظف يبقي الطلبات الجديدة دون إسناد.','With no selected agents, new tickets remain unassigned.')}</p>`+checks('available_agent',agents.map(a=>[a.id,a.name]),c.available_agents)+
 field('retention_days',sv('مدة احتفاظ المحتوى المغلق بالأيام','Closed-content retention days'),'number',ret.policy?.days||180)+select('retention_enabled',sv('تفعيل سياسة الاحتفاظ','Enable retention policy'),[['false',sv('معطل','Disabled')],['true',sv('مفعل','Enabled')]],String(Boolean(ret.policy?.enabled)))+
 area('retention_evidence',sv('مرجع السياسة، اتركه فارغًا دون تعديل الاحتفاظ','Policy reference; leave blank to keep retention unchanged'),'',false),async(d,f)=>{
 const checked=name=>[...f.querySelectorAll(`input[name=${name}]:checked`)].map(e=>e.value);
 await send(path+'/integration-settings','PUT',{...c,sending_paused:d.sending_paused==='true',start_hour:Number(d.start_hour),end_hour:Number(d.end_hour),sla_minutes:Number(d.sla_minutes),max_active:Number(d.max_active),workdays:checked('workday').map(Number),holidays:d.holidays.split(/\s+/).filter(Boolean),available_agents:checked('available_agent')});
 if(d.retention_evidence)await send(path+'/retention','PUT',{days:Number(d.retention_days),enabled:d.retention_enabled==='true',evidence:d.retention_evidence});
 });
 }catch(e){toast(e.message)}
}
// R12.2: live check of this environment's private bucket and of the server's file validation. Nothing is simulated.
// Owner decision 2026-12-12: no malware scanner; the panel says so instead of implying files are virus-free.
async function providerMediaVerify(trigger){
 const panel=document.querySelector('#integration-diagnostics-panel');
 if(!panel)return;
 trigger.disabled=true;trigger.setAttribute('aria-busy','true');
 try{
  const r=await send('/admin/integrations/media/verify','POST',{});
  if(!panel.isConnected)return;
  const st=r.storage,va=r.validation;
  const state=(ok,label)=>`<span class="media-check" data-ok="${ok?'yes':'no'}">${label}</span>`;
  const code=c=>c?`<small class="service-code">${esc(c)}</small>`:'';
  const corsLabel={ok:sv('يسمح بالرفع من العناوين المحددة فقط','Allows uploads from the listed origins only'),missing:sv('ينقصه عنوان أو أكثر','Missing one or more origins'),wildcard:sv('يحتوي قاعدة مفتوحة لكل العناوين','Contains an open wildcard rule'),unreadable:sv('لا تسمح المفاتيح بقراءة الإعداد','The keys cannot read this setting'),not_run:sv('لم يُفحص','Not checked')}[st.cors.status]||st.cors.status;
  const expect=(ok,label)=>state(ok,ok?label:sv('لا يعمل كما يجب','Not working as expected'));
  const mb=n=>Math.round(n/1048576)+' MB';
  const rows=[
   [sv('مخزن الملفات','Storage'),state(st.configured,st.configured?esc(st.bucket)+' · '+esc(st.endpoint_host):sv('غير مُعد','Not configured')),code(st.error)],
   [sv('الوصول والكتابة','Access and write test'),state(st.write_probe==='ok',st.write_probe==='ok'?sv('نجحت الكتابة ثم الحذف','Wrote and deleted a test object'):sv('لم ينجح','Did not succeed')),''],
   [sv('قاعدة الرفع من المتصفح (CORS)','Browser upload rule (CORS)'),state(st.cors.status==='ok',corsLabel),code(st.cors.code)+(st.cors.missing?.length?`<small>${esc(st.cors.missing.join(', '))}</small>`:'')],
   [sv('ملف صالح','Valid file'),expect(va.valid_image_accepted,sv('قُبل كما هو متوقع','Accepted, as expected')),''],
   [sv('ملف تنفيذي','Executable file'),expect(va.executable_rejected,sv('رُفض كما هو متوقع','Rejected, as expected')),''],
   [sv('نص برمجي','Script'),expect(va.script_rejected,sv('رُفض كما هو متوقع','Rejected, as expected')),''],
   [sv('ملف PDF بمحتوى قابل للتشغيل','PDF with runnable content'),expect(va.active_pdf_rejected,sv('رُفض كما هو متوقع','Rejected, as expected')),''],
   [sv('فحص البرمجيات الضارة','Malware scanning'),`<span class="media-check" data-ok="no">${sv('غير مستخدم','Not used')}</span>`,`<small>${sv('تتحقق المنصة من نوع الملف وحجمه وبصمته وتمنع المحتوى القابل للتشغيل. هذا ليس فحصًا للبرمجيات الضارة.','The platform checks file type, size and fingerprint and blocks runnable content. This is not a malware scan.')}</small>`]
  ];
  const limits=Object.entries(r.limits.channels).map(([c,kinds])=>`<tr><td>${esc(c)}</td><td>${Object.entries(kinds).map(([k,m])=>esc(k)+' '+mb(Math.max(...Object.values(m)))).join(' · ')}</td></tr>`);
  panel.innerHTML=`<h2>${sv('تخزين الملفات','File storage')}</h2>`+
   alertBox({tone:r.ready?'success':'warning',title:r.ready?sv('جاهز لرفع المرفقات','Ready for attachments'):sv('الرفع غير متاح بعد','Uploads are not available yet'),body:r.ready?sv('اجتاز التخزين والتحقق من الملفات كل الفحوص الحية.','Storage and file validation passed every live check.'):sv('أكمل البنود غير المكتملة أدناه. لا يُرسل أي ملف قبل التحقق منه.','Complete the items below. No file is sent before it is validated.')})+
   table([sv('الفحص','Check'),sv('النتيجة','Result'),sv('التفاصيل','Details')],rows.map(([a,b,c])=>`<tr><td>${a}</td><td>${b}</td><td>${c||'—'}</td></tr>`))+
   `<h3>${sv('عناوين الرفع المسموحة','Allowed upload origins')}</h3><p>${r.upload_origins.length?esc(r.upload_origins.join(', ')):sv('لا يوجد عنوان صالح.','No valid origin.')}</p>`+
   (st.write_probe==='ok'&&st.cors.status!=='ok'&&r.upload_origins.length?`<p>${button('integration-media-cors',sv('تطبيق قاعدة الرفع لهذه العناوين','Apply the upload rule for these origins'),'light')}</p>`:'')+
   `<h3>${sv('حدود الإرسال حسب القناة','Sending limits by channel')}</h3>`+table([sv('القناة','Channel'),sv('الحد الأقصى','Maximum')],limits);
  panel.querySelector('#integration-media-cors')?.addEventListener('click',async e=>{
   e.currentTarget.disabled=true;
   try{await send('/admin/integrations/media/cors','POST',{});toast(sv('طُبقت قاعدة الرفع.','Upload rule applied.'));await providerMediaVerify(trigger)}
   catch(error){toast(serviceError(error));e.currentTarget.disabled=false}
  });
  panel.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
 }catch(error){if(error.name!=='AbortError')toast(serviceError(error))}
 finally{trigger.disabled=false;trigger.removeAttribute('aria-busy')}
}

async function providerDiagnostics(){
 const path=providerScope();
 const panel=document.querySelector('#integration-diagnostics-panel');
 if(!path||!panel)return;
 try{
 const [ops,ready]=await Promise.all([api(path+'/integration-operations'),api(path+'/integration-readiness')]);
 if(!panel.isConnected||path!=='/admin/workspaces/'+providerWorkspace)return;
 const yes=b=>b?sv('متوفر','Available'):sv('غير مثبت','Not established');
 const recovery=(kind,id,label)=>`<button type="button" class="small light" data-recovery="${kind}" data-id="${esc(id)}">${label}</button>`;
 const rowsOrEmpty=(headers,items)=>items.length?table(headers,items):`<p>${sv('لا توجد عناصر تحتاج إجراءً.','No items require action.')}</p>`;
 panel.innerHTML=`<h2>${sv('التشخيص والجاهزية','Diagnostics and readiness')}</h2><p>${sv('فحص الوصول أو تسجيل الموافقة لا يثبت تسليم الرسائل ولا اعتماد الإنتاج. إعادة المعالجة تعيد العنصر للطابور؛ يحتاج العامل إلى التشغيل.','Access checks and approval records do not prove delivery or production approval. Recovery returns items to the queue; the worker must be running.')}</p>`+
 alertBox({tone:ops.health.healthy?'success':'warning',title:sv('صحة الطوابير: ','Queue health: ')+(ops.health.healthy?sv('ضمن الحدود المحددة','Within configured thresholds'):sv('تحتاج مراجعة','Review required')),body:sv('هذه قراءة للطابور وليست إثبات اتصال بالقنوات.','This is queue state, not proof of channel connectivity.')})+
 rowsOrEmpty([sv('الطابور','Queue'),sv('بانتظار المعالجة','Pending'),sv('جاهز للمعالجة','Due'),sv('عمر الأقدم بالثواني','Oldest due seconds'),sv('الحالة','Status')],Object.entries(ops.health.queues).map(([k,q])=>`<tr><td>${esc(({agents:sv('الوكلاء','AI agents'),inbound:sv('الوارد','Inbound'),outbound:sv('الصادر','Outbound'),media:sv('المرفقات','Attachments'),email:sv('البريد','Email'),deletions:sv('الحذف','Deletion'),leads:sv('عملاء محتملون','Leads'),page_posts:sv('منشورات الصفحات','Page posts')})[k]||k)}</td><td>${q.pending}</td><td>${q.due}</td><td>${q.oldest_due_seconds}</td><td>${q.paused?sv('إرسال موقوف','Sending paused'):q.healthy?sv('طبيعي','Normal'):sv('تحتاج مراجعة','Review required')}</td></tr>`))+
 `<div class="service-kpis"><div><strong>${ops.dead_events.length}</strong><span>${sv('أحداث متعثرة','Failed events')}</span></div><div><strong>${ops.review.length}</strong><span>${sv('رسائل تحتاج مراجعة','Messages needing review')}</span></div><div><strong>${ops.overdue_followups.length}</strong><span>${sv('متابعات متأخرة','Overdue follow-ups')}</span></div></div>`+
 rowsOrEmpty([sv('الحساب','Account'),sv('اعتماد موثق','Approval evidence'),sv('وارد مرصود','Inbound observed'),sv('صادر مقبول','Outbound accepted')],ready.accounts.map(a=>`<tr><td>${esc(a.channel)}<small>${esc(a.id)}</small></td><td>${yes(a.approval_documented)}</td><td>${yes(a.inbound_observed)}</td><td>${yes(a.outbound_accepted)}</td></tr>`))+
 `<h3>${sv('جاهزية إعدادات الملفات','Media configuration readiness')}</h3><p>${sv('وجود الإعداد لا يثبت نجاح الاتصال بالتخزين. استخدم «التحقق من تخزين الملفات».','Configured values do not prove storage works. Use Verify file storage.')}</p>`+rowsOrEmpty([sv('الإعداد','Setting'),sv('الحالة','Status')],Object.entries(ready.media_configuration).map(([k,v])=>`<tr><td>${esc(sv(...integrationLabels[k]))}</td><td>${yes(v)}</td></tr>`))+
 `<h3>${sv('الأحداث المتعثرة','Failed events')}</h3>`+rowsOrEmpty([sv('المعرف','ID'),sv('المحاولات','Attempts'),sv('السبب','Reason'),sv('الإجراء','Action')],ops.dead_events.map(e=>`<tr><td>${esc(e.id)}</td><td>${e.attempts}</td><td>${esc(e.error)}</td><td>${recovery('event-retry',e.id,sv('إعادة معالجة','Reprocess'))}</td></tr>`))+
 `<h3>${sv('مرفقات قيد المتابعة','Attachments needing follow-up')}</h3>`+rowsOrEmpty([sv('المعرف','ID'),sv('الحالة','Status'),sv('السبب','Reason'),sv('الإجراء','Action')],ops.media_jobs.map(e=>`<tr><td>${esc(e.id)}</td><td>${ss(e.state)}</td><td>${esc(e.error)}</td><td>${e.state==='dead'?recovery('media-retry',e.id,sv('إعادة الفحص','Retry processing')):'—'}</td></tr>`))+
 `<h3>${sv('تسوية الإرسال','Outbound reconciliation')}</h3><p>${sv('تحقق لدى المنصة قبل التسوية. لا تعاد الرسائل مجهولة النتيجة تلقائيًا.','Check with the platform before reconciliation. Unknown sends are never automatically resent.')}</p>`+rowsOrEmpty([sv('المعرف','ID'),sv('الحالة','Status'),sv('السبب','Reason'),sv('الإجراء','Action')],ops.review.map(e=>`<tr><td>${esc(e.id)}</td><td>${ss(e.state)}</td><td>${esc(e.error)}</td><td>${recovery('reconcile',e.id,sv('تسوية موثقة','Record reconciliation'))}</td></tr>`));
 panel.querySelectorAll('[data-recovery]').forEach(b=>b.onclick=()=>{
 const kind=b.dataset.recovery;const ident=b.dataset.id;
 const fields=kind==='reconcile'?select('action',sv('نتيجة التحقق','Verified outcome'),[['cancel',sv('إلغاء نية الإرسال محليًا','Cancel local send intent')],['accepted',sv('قبول مثبت لدى المنصة','Confirmed platform acceptance')]])+field('provider_id',sv('معرف رسالة المنصة عند إثبات القبول','Platform message ID for acceptance'),'text','',false)+area('evidence',sv('دليل التحقق: عشرة أحرف على الأقل، دون أسرار','Verification evidence: at least ten characters; no secrets')):`<p class="full">${sv('سيعود العنصر إلى الطابور مع بقاء التحقق وإزالة التكرار وفحص الملفات فعالة.','The item will return to the queue with validation, deduplication and file scanning enforced.')}</p>`;
 modal(sv('مراجعة إجراء التشغيل','Review recovery action'),fields,async d=>{await send(path+'/integration-operations/'+kind+'/'+ident,'POST',d)});
 });
 panel.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
 }catch(error){if(panel.isConnected&&error.name!=='AbortError')toast(serviceError(error))}
}

function providerLink(view,label,params={}){
 const query=new URLSearchParams({lang:LANG,...params});
 return '<a class="button light" href="/provider/'+esc(view)+'?'+esc(query.toString())+'">'+esc(label)+'</a>';
}

async function providerOverview(main){
 const [companies,ops]=await Promise.all([api('/admin/tenants'),api('/admin/operations')]);
 const companiesActive=companies.filter(t=>t.status==='active').length;
 const queuesNeedingReview=Object.values(ops.queues).reduce((sum,queue)=>sum+
  ['dead','unknown','failed','blocked','blocked_hold','rejected'].reduce((total,key)=>total+(queue[key]||0),0),0);
 const actions=[
  ['tenants',sv('الشركات والمستخدمون','Companies and users'),sv('حالة الشركة والأعضاء والأدوار','Workspace status, members and roles')],
  ['commerce',sv('الباقات والفوترة','Plans and billing'),sv('الباقات والاشتراكات ومسودات الفواتير','Plans, subscriptions and invoice drafts')],
  ['integrations',sv('القنوات والمزودون','Channels and providers'),sv('الربط، مفاتيح الاعتماد وإعدادات الإطلاق','Connections, credentials and launch controls')],
  ['agentpolicy',sv('سياسات الذكاء الاصطناعي','AI policies'),sv('التشغيل والحصص وتقديرات الاستخدام','Availability, quotas and usage estimates')],
  ['operations',sv('صحة التشغيل','System operations'),sv('الطوابير والأحداث والإخفاقات','Queues, webhooks and failures')],
  ['audit',sv('سجل التدقيق','Audit log'),sv('التغييرات التي أجراها مدير المنصة','Platform administrator activity')],
  ['requests',sv('طلبات الخدمات','Service requests'),sv('الطلبات الواردة للخدمات المعتمدة','Intake for approved services')],
  ['content',sv('محتوى الموقع','Site content'),sv('تحرير المحتوى المنشور من بوابة الإدارة','Edit published content from the provider portal')]
 ];
 main.innerHTML=heading(sv('مركز إدارة المنصة','Provider console'),sv('شركات Labbily وخدماتها وتشغيلها','Labbily workspaces, services and operations'))+
  '<div class="service-kpis">'+[[companiesActive,sv('شركات نشطة','Active workspaces')],[queuesNeedingReview,sv('عناصر تحتاج مراجعة','Items needing review')],
  [ops.system.database==='reachable'?sv('متاحة','Reachable'):sv('غير متاحة','Unavailable'),sv('قاعدة البيانات','Database')]].map(([value,label])=>
   '<div><strong>'+esc(value)+'</strong><span>'+label+'</span></div>').join('')+'</div>'+
  '<div class="catalog-grid">'+actions.map(([view,label,desc])=>uiCard('<span class="tile-icon">'+icon(workspaceIcons[view])+'</span><h2>'+label+'</h2><p>'+desc+'</p>'+providerLink(view,sv('فتح','Open')+' '+label),'provider-section-card')).join('')+'</div>'+
  uiCard(disclosure(sv('دليل الخدمات المعتمد','Approved service catalog'),
   table([sv('الخدمة','Service'),sv('الإتاحة','Availability')],catalog.services.map(service=>
    `<tr><td>${esc(service.name)}</td><td>${solutionStatus(service)}</td></tr>`))));
}

async function providerTenantsView(main){
 await tenantsView(main);
 const sheet=main.querySelector('.data-sheet');
 if(!sheet)return;
 const actions=tableRow=>{
  const control=tableRow.querySelector('[data-tenant]');
  const id=control.dataset.tenant;
  const cell=control.parentElement;
  cell.insertAdjacentHTML('beforeend',' <button type="button" class="light small" data-provider-members>'+sv('المستخدمون','Users')+'</button>'+
   ' '+providerLink('commerce',sv('الفوترة','Billing'),{workspace:id})+
   ' '+providerLink('agentpolicy',sv('حدود الذكاء','AI limits'),{workspace:id}));
  cell.querySelector('[data-provider-members]').onclick=()=>providerMembers(main,id,tableRow.cells[0].textContent);
 };
 sheet.querySelectorAll('tbody tr').forEach(actions);
 sheet.insertAdjacentHTML('beforebegin',filterBar(sv('فلاتر الشركات','Workspace filters'),searchField('provider-workspace-search',sv('بحث في الشركات','Search workspaces'))));
 wireTableFilters(main,'provider-workspace-search',sv('لا توجد شركات مطابقة','No matching workspaces'));
}
async function providerMembers(main,id,name){
 const path='/admin/workspaces/'+encodeURIComponent(id)+'/members';
 try{
  const users=await api(path);
  if(!main.isConnected)return;
  const rights=Object.entries(labels).filter(([key])=>['admin','supervisor','sales','marketing','services','reader'].includes(key));
  const edit=(member)=>{
   const fields=select('role',sv('الدور','Role'),rights,member?.role||'reader');
   modal(member?sv('تعديل صلاحيات المستخدم','Edit user access'):sv('دعوة مستخدم للشركة','Invite workspace user'),
    '<p class="full">'+esc(name)+'</p>'+fields+
    (member?select('active',sv('حالة الدخول','Sign-in access'),[['true',sv('نشط','Active')],['false',sv('موقوف','Disabled')]],String(Boolean(member.active))):
     field('email',tr("البريد الإلكتروني"),'email')+'<p class="full micro">'+sv('يختار المستخدم كلمة مروره بنفسه عند قبول الدعوة. انسخ الرابط وأرسله له.','The user sets their own password when accepting. Copy the link and send it to them.')+'</p>'),
    async data=>{
     try{
      if(member)await send(path+'/'+encodeURIComponent(member.id),'PATCH',{role:data.role,active:data.active==='true'});
      else{
       const created=await send(path,'POST',{email:data.email,role:data.role});
       const link=location.origin+created.accept_path;
       setTimeout(()=>{dialog.innerHTML='<div class="dialog-header"><h2 id="dialog-title">'+sv('رابط الدعوة','Invitation link')+'</h2></div><p>'+sv('يظهر مرة واحدة ويُستخدم مرة واحدة وينتهي بعد 7 أيام.','Shown once, works once, expires after 7 days.')+'</p><input readonly dir="ltr" value="'+esc(link)+'" aria-label="'+sv('رابط الدعوة','Invitation link')+'"><div class="actions">'+button('close-invite-link',sv('إغلاق','Close'),'light')+'</div>';dialog.querySelector('#close-invite-link').onclick=()=>dialog.close();if(!dialog.open)dialog.showModal();dialog.querySelector('input').select()},0);
      }
     }catch(error){throw Error(serviceError(error))}
    });
  };
  dialog.innerHTML='<div class="dialog-header"><h2 id="dialog-title">'+sv('مستخدمو الشركة','Workspace users')+' · '+esc(name)+'</h2>'+
   button('close-members',sv('إغلاق','Close'),'light')+'</div>'+
   filterBar(sv('فلاتر المستخدمين','User filters'),searchField('provider-member-search',sv('بحث بالاسم أو البريد','Search by name or email'))+
    button('add-provider-member',sv('دعوة مستخدم','Invite user')))+
   table([tr("الاسم"),tr("البريد"),sv('الدور','Role'),sv('حالة الدخول','Sign-in access'),''],users.map(member=>
    `<tr><td><bdi>${esc(member.name)}</bdi></td><td><bdi dir="ltr">${esc(member.email)}</bdi></td><td>${esc(labels[member.role]||member.role)}</td><td>${member.active?sv('نشط','Active'):sv('موقوف','Disabled')}</td><td><button class="light small" type="button" data-provider-member="${esc(member.id)}">${sv('تعديل','Edit')}</button></td></tr>`));
  dialog.querySelector('#close-members').onclick=()=>dialog.close();
  const openEditor=member=>{dialog.close();edit(member)};
  dialog.querySelector('#add-provider-member').onclick=()=>openEditor(null);
  dialog.querySelectorAll('[data-provider-member]').forEach(control=>control.onclick=()=>openEditor(users.find(member=>member.id===control.dataset.providerMember)));
  wireTableFilters(dialog,'provider-member-search',sv('لا يوجد مستخدمون مطابقون','No matching users'));
  dialog.showModal();
 }catch(error){if(error.name!=='AbortError')toast(serviceError(error))}
}

const providerQueueLabels={
 inbound:['أحداث القنوات','Channel events'],legacy_inbound:['أحداث WhatsApp القديمة','Legacy WhatsApp events'],
 outbound:['صندوق الإرسال','Outbound'],media:['المرفقات','Attachments'],email:['البريد','Email'],deletions:['الحذف','Deletion'],
 leads:['العملاء المحتملون','Leads'],page_posts:['منشورات الصفحات','Page posts'],agents:['الوكلاء','AI agents'],
 knowledge:['فهرسة المعرفة','Knowledge indexing'],workflows:['مسارات الأتمتة','Workflows']
};
async function providerOperationsView(main){
 const [r,tenants]=await Promise.all([api('/admin/operations'),api('/admin/tenants')]);
 main.innerHTML=heading(sv('صحة التشغيل','System operations'),sv('حالات الطوابير والأحداث المسجلة','Persisted queue and webhook states'),
  button('refresh-provider-health',sv('تحديث','Refresh'),'light'))+
  uiCard('<h2>'+sv('حالة المنصة','System health')+'</h2><p>'+
   sv('قاعدة البيانات متاحة','Database reachable')+' · '+esc(r.system.version)+' · '+esc(date(r.system.checked_at))+'</p>')+
  uiCard('<h2>'+sv('طوابير العامل','Worker queues')+'</h2><p>'+
   sv('هذه لقطة للمهام المسجلة. صحة الاتصال الخارجي ونبض العامل لهما فحوص منفصلة.','This snapshot shows stored jobs. External connectivity and worker heartbeat have separate checks.')+'</p>'+
   table([sv('الطابور','Queue'),sv('الحالات والأعداد','States and counts')],Object.entries(r.queues).map(([key,states])=>
   `<tr><td>${sv(...providerQueueLabels[key])}</td><td>${Object.entries(states).map(([state,count])=>ss(state)+' · '+count).join('<br>')||sv('لا توجد سجلات','No records')}</td></tr>`)))+
  uiCard('<h2>'+sv('أحداث Webhook حسب القناة','Webhook events by channel')+'</h2>'+
   (r.webhooks.length?table([sv('القناة','Channel'),sv('الحالة','State'),sv('العدد','Count'),sv('آخر حدث في الحالة','Last event in state')],r.webhooks.map(row=>
    `<tr><td>${esc(row.channel)}</td><td>${ss(row.state)}</td><td>${row.count}</td><td>${epoch(row.last_received_at)}</td></tr>`)):
    empty(sv('لا توجد أحداث قناة مسجلة','No recorded channel events'))))+
  uiCard('<h2>'+sv('تشخيص شركة محددة','Workspace diagnostics')+'</h2>'+
   filterBar(sv('الشركة','Workspace'),select('diagnostics_workspace',sv('الشركة','Workspace'),[['',sv('اختر شركة','Select a workspace')],...tenants.map(t=>[t.id,t.name])])+
   '<span id="workspace-diagnostics-link"></span>'))+
  uiCard('<h2>'+sv('أخطاء الاستقبال القديم','Legacy inbound failures')+'</h2>'+
   (r.failed_events.length?table([sv('الحدث','Event'),sv('المحاولات','Attempts'),sv('السبب','Reason'),sv('الوقت','Time'),''],r.failed_events.map(row=>
    `<tr><td>${esc(row.id)}</td><td>${row.attempts}</td><td>${esc(row.error)}</td><td>${date(row.created_at)}</td><td><button class="light small" type="button" data-legacy-retry="${esc(row.id)}">${sv('إعادة المعالجة','Reprocess')}</button></td></tr>`)):
    empty(sv('لا توجد أخطاء مستنفدة','No exhausted failures'))));
 const workspace=main.querySelector('[name=diagnostics_workspace]');
 workspace.onchange=()=>{main.querySelector('#workspace-diagnostics-link').innerHTML=workspace.value?
  providerLink('integrations',sv('فتح التشخيص','Open diagnostics'),{workspace:workspace.value,section:'diagnostics'}):''};
 main.querySelector('#refresh-provider-health').onclick=()=>renderDashboard('operations');
 wireRows('data-legacy-retry',async id=>{await send('/admin/operations/'+encodeURIComponent(id)+'/retry','POST',{});await renderDashboard('operations')});
}
