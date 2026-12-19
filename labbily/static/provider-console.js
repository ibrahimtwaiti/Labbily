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

// Provider home (2026-12-18 design): attention strip, KPI sparklines, message trend, subscription ring,
// recent companies and queues needing review, from one provider-only aggregate (/admin/dashboard).
const pdLocale=()=>LANG==='en'?'en-GB':'ar-SA-u-ca-gregory-nu-latn';
const pdNumber=value=>Number(value||0).toLocaleString(pdLocale());
const pdMoney=value=>'$'+Number(value||0).toLocaleString(pdLocale(),{minimumFractionDigits:2,maximumFractionDigits:2});
const pdDay=iso=>new Intl.DateTimeFormat(pdLocale(),{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(iso+'T00:00:00Z'));
function pdAgo(seconds){
 if(!seconds)return sv('لا نشاط بعد','No activity yet');
 const diff=Math.round(seconds-Date.now()/1000),rtf=new Intl.RelativeTimeFormat(pdLocale(),{numeric:'auto'});
 for(const [unit,size] of [['day',86400],['hour',3600],['minute',60]])if(Math.abs(diff)>=size)return rtf.format(Math.round(diff/size),unit);
 return sv('الآن','Just now');
}
// Change against the previous period: a percentage when there is a base, otherwise the plain difference.
function pdDelta(value,previous,{higherIsBad=false}={}){
 const now=Number(value||0),before=Number(previous||0),diff=now-before;
 if(!diff)return '<span class="pd-pill pd-flat">'+sv('بلا تغيير','No change')+'</span>';
 const text=before?Math.round(Math.abs(diff)/before*100)+'%':pdNumber(Math.abs(diff));
 const good=(diff>0)!==higherIsBad;
 return '<span class="pd-pill '+(good?'pd-good':'pd-bad')+'">'+(diff>0?'↑':'↓')+' '+text+'</span>';
}
function pdSpark(series,kind){
 const width=200,height=44,max=Math.max(1,...series),step=series.length>1?width/(series.length-1):width;
 if(kind==='bars'){
  const bar=width/series.length;
  return '<svg class="pd-spark" viewBox="0 0 '+width+' '+height+'" preserveAspectRatio="none" aria-hidden="true"><line class="pd-base" x1="0" x2="'+width+'" y1="'+(height-.5)+'" y2="'+(height-.5)+'"/>'+series.map((v,i)=>!v?'':
   '<rect x="'+(i*bar+bar*.15).toFixed(1)+'" y="'+(height-Math.max(2,v/max*(height-4))).toFixed(1)+'" width="'+(bar*.7).toFixed(1)+'" height="'+Math.max(2,v/max*(height-4)).toFixed(1)+'" rx="1.5"/>').join('')+'</svg>';
 }
 const points=series.map((v,i)=>(i*step).toFixed(1)+' '+(height-3-v/max*(height-8)).toFixed(1));
 const line='M'+points.join(' L');
 return '<svg class="pd-spark" viewBox="0 0 '+width+' '+height+'" preserveAspectRatio="none" aria-hidden="true"><path class="pd-area" d="'+line+' L'+width+' '+height+' L0 '+height+'Z"/><path class="pd-line" d="'+line+'"/></svg>';
}
function pdKpi(key,tone,glyph,label,value,delta,note,series,kind){
 return '<article class="pd-card pd-kpi pd-'+tone+'" data-kpi="'+key+'"><div class="pd-kpi-top"><h2>'+label+'</h2><span class="pd-glyph">'+icon(glyph)+'</span></div>'+
  '<p class="pd-value">'+esc(value)+'</p><p class="pd-note">'+delta+'<span>'+note+'</span></p>'+pdSpark(series,kind)+'</article>';
}
function pdTrend(data){
 const {inbound,outbound}=data.trend,total=inbound.map((v,i)=>v+outbound[i]),width=640,height=210,n=total.length;
 // An even ceiling keeps the three gridline labels distinct (0, half, max) for small counts.
 const max=Math.max(2,Math.ceil(Math.max(...inbound,...outbound)/2)*2);
 const x=i=>n>1?40+i*(width-50)/(n-1):40,y=v=>height-24-v/max*(height-44);
 const path=list=>'M'+list.map((v,i)=>x(i).toFixed(1)+' '+y(v).toFixed(1)).join(' L');
 const grid=[0,.5,1].map(f=>'<line x1="40" x2="'+width+'" y1="'+y(max*f).toFixed(1)+'" y2="'+y(max*f).toFixed(1)+'"/><text x="34" y="'+(y(max*f)+4).toFixed(1)+'" text-anchor="end">'+pdNumber(max*f)+'</text>').join('');
 const start=new Date(data.period.start+'T00:00:00Z'),label=i=>pdDay(new Date(start.getTime()+i*864e5).toISOString().slice(0,10));
 const ticks=[0,Math.floor((n-1)/2),n-1].map(i=>'<text x="'+x(i).toFixed(1)+'" y="'+(height-4)+'" text-anchor="'+(i===0?'start':i===n-1?'end':'middle')+'">'+esc(label(i))+'</text>').join('');
 const peak=total.reduce((best,v,i)=>v>total[best]?i:best,0),sum=total.reduce((a,b)=>a+b,0);
 return '<article class="pd-card pd-trend"><div class="pd-card-head"><div><h2>'+sv('نشاط الرسائل عبر كل الشركات','Messages across all companies')+'</h2><p>'+sv('الواردة والصادرة يوميًا','Inbound and outbound per day')+'</p></div>'+
  '<ul class="pd-legend"><li class="pd-in">'+sv('واردة','Inbound')+'</li><li class="pd-out">'+sv('صادرة','Outbound')+'</li></ul></div>'+
  '<svg class="pd-chart" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="'+esc(sv('الرسائل في الفترة: ','Messages in period: ')+pdNumber(sum))+'"><g class="pd-grid">'+grid+'</g><g class="pd-ticks">'+ticks+'</g>'+
  '<path class="pd-area" d="'+path(inbound)+' L'+x(n-1).toFixed(1)+' '+(height-24)+' L40 '+(height-24)+'Z"/><path class="pd-line pd-in" d="'+path(inbound)+'"/><path class="pd-line pd-out" d="'+path(outbound)+'"/></svg>'+
  '<dl class="pd-foot"><div><dt>'+sv('إجمالي الفترة','Period total')+'</dt><dd>'+pdNumber(sum)+'</dd></div><div><dt>'+sv('الفترة السابقة','Previous period')+'</dt><dd>'+pdNumber(data.trend.previous)+'</dd></div>'+
  '<div><dt>'+sv('الذروة','Peak')+'</dt><dd>'+(sum?esc(label(peak))+' ('+pdNumber(total[peak])+')':'—')+'</dd></div></dl></article>';
}
function pdRing(subs){
 const parts=[['trial',sv('تجريبية','Trial')],['paused',sv('موقوفة','Paused')],['none',sv('بلا اشتراك','No subscription')],['suspended',sv('معلّقة','Suspended')]];
 const total=parts.reduce((sum,[key])=>sum+subs[key],0),length=2*Math.PI*44;
 let offset=0;
 const arcs=parts.map(([key])=>{const size=total?subs[key]/total*length:0,arc='<circle class="pd-arc pd-'+key+'" cx="60" cy="60" r="44" stroke-dasharray="'+size.toFixed(2)+' '+length.toFixed(2)+'" stroke-dashoffset="'+(-offset).toFixed(2)+'"/>';offset+=size;return arc}).join('');
 return '<article class="pd-card pd-ring"><div class="pd-card-head"><div><h2>'+sv('الشركات حسب الاشتراك','Companies by subscription')+'</h2><p>'+sv('الحالة الآن','Current state')+'</p></div></div>'+
  '<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="pd-track" cx="60" cy="60" r="44"/><g transform="rotate(-90 60 60)">'+arcs+'</g><text x="60" y="56" class="pd-ring-label">'+sv('الإجمالي','Total')+'</text><text x="60" y="74" class="pd-ring-value">'+pdNumber(total)+'</text></svg>'+
  '<ul>'+parts.map(([key,label])=>'<li class="pd-'+key+'"><span>'+label+'</span><b>'+pdNumber(subs[key])+'</b></li>').join('')+'</ul></article>';
}
function pdAttention(att){
 const href=view=>'/provider/'+view+'?lang='+LANG;
 const items=[
  ['integrations','pd-danger','cable',att.channels.count,sv('قنوات تحتاج إعادة ربط','Channels to reconnect'),att.channels.tenants.join(' · ')||sv('كل القنوات متصلة','All channels connected')],
  ['operations','pd-warn','queue',att.failures.count,sv('عناصر طابور تحتاج مراجعة','Queue items to review'),att.failures.count?sv('من صحة التشغيل','From system operations'):sv('الطوابير سليمة','Queues are healthy')],
  ['commerce','pd-info','setup-checklist',att.registrations.count,sv('طلبات تسجيل بانتظارك','Registrations waiting'),sv('مراجعة واعتماد','Review and approve')],
  ['support','pd-info','help-center',att.support.count,sv('تذاكر دعم مفتوحة','Open support tickets'),sv('مفتوحة أو قيد المعالجة','Open or in progress')],
  ['commerce','pd-warn','plans',att.paused.count,sv('اشتراكات موقوفة','Paused subscriptions'),att.paused.tenants.join(' · ')||sv('لا اشتراكات موقوفة','None paused')]
 ];
 const open=items.reduce((sum,item)=>sum+item[3],0);
 return '<section class="pd-card pd-attention" aria-labelledby="pd-attention-title"><div class="pd-attention-lead"><strong>'+pdNumber(open)+'</strong><h2 id="pd-attention-title">'+(open?sv('عناصر تحتاج إجراءك','Items need your action'):sv('لا شيء ينتظرك الآن','Nothing needs you now'))+'</h2></div>'+
  items.map(([view,tone,glyph,count,label,detail])=>'<a class="pd-attn '+(count?tone:'pd-calm')+'" href="'+href(view)+'" data-attention="'+view+'"><span class="pd-glyph">'+icon(glyph)+'</span><b>'+pdNumber(count)+' '+label+'</b><small>'+esc(detail)+'</small></a>').join('')+'</section>';
}
function pdCompanies(list){
 const status={active:[sv('نشطة','Active'),'pd-good'],setup:[sv('قيد الإعداد','Setting up'),'pd-flat'],suspended:[sv('معلّقة','Suspended'),'pd-bad']};
 const plan=c=>c.subscription==='none'?sv('بلا اشتراك','No subscription'):esc(c.plan)+' · '+(c.subscription==='trial'?sv('تجريبية','Trial'):sv('موقوفة','Paused'));
 const logos=c=>c.channels.length?'<span class="pd-chans">'+c.channels.map(key=>'<span class="pd-chan" title="'+esc(channelLogoTitles[key]||key)+'">'+channelLogo(key)+'</span>').join('')+'<span class="visually-hidden">'+esc(c.channels.map(key=>channelLogoTitles[key]||key).join(', '))+'</span></span>':'<span class="pd-muted">—</span>';
 const rows=list.map(c=>{const [label,tone]=status[c.status]||[esc(c.status),'pd-flat'];return '<tr><th scope="row"><span class="pd-company"><span class="pd-avatar" aria-hidden="true">'+esc((c.name||'?').trim()[0]||'?')+'</span><span>'+esc(c.name)+'<small dir="ltr">'+esc(c.id)+'</small></span></span></th>'+
  '<td><span class="pd-pill '+tone+'">'+label+'</span></td><td>'+logos(c)+'</td><td>'+plan(c)+'</td><td>'+esc(pdAgo(c.last_activity))+'</td></tr>'}).join('');
 return '<article class="pd-card pd-companies"><div class="pd-card-head"><div><h2>'+sv('الشركات','Companies')+'</h2><p>'+sv('حسب آخر نشاط','By latest activity')+'</p></div>'+providerLink('tenants',sv('كل الشركات','All companies'))+'</div>'+
  (rows?'<div class="pd-table" role="region" tabindex="0" aria-label="'+sv('الشركات','Companies')+'"><table><thead><tr><th scope="col">'+sv('الشركة','Company')+'</th><th scope="col">'+sv('الحالة','Status')+'</th><th scope="col">'+sv('القنوات','Channels')+'</th><th scope="col">'+sv('الاشتراك','Subscription')+'</th><th scope="col">'+sv('آخر نشاط','Last activity')+'</th></tr></thead><tbody>'+rows+'</tbody></table></div>':
   '<p class="pd-empty">'+sv('لا توجد شركات بعد. أضف أول شركة من صفحة الشركات.','No companies yet. Add the first one from Companies.')+'</p>')+'</article>';
}
function pdOperations(items){
 const queues={inbound:sv('الرسائل الواردة','Inbound messages'),outbound:sv('الإرسال','Outbound sending'),media:sv('الوسائط','Media'),email:sv('البريد','Email'),deletions:sv('طلبات الحذف','Deletions'),leads:sv('العملاء المحتملون','Leads'),page_posts:sv('منشورات الصفحات','Page posts'),agents:sv('الوكلاء','Agents'),knowledge:sv('المعرفة','Knowledge'),workflows:sv('الأتمتة','Automation'),legacy_inbound:sv('الويبهوك القديم','Legacy webhooks')};
 const states={dead:sv('فشل نهائي','Failed permanently'),failed:sv('فشل','Failed'),unknown:sv('نتيجة غير مؤكدة','Outcome unknown'),blocked:sv('محظور','Blocked'),blocked_hold:sv('موقوف مؤقتًا','On hold'),rejected:sv('مرفوض','Rejected')};
 const body=items.length?'<ol>'+items.map(o=>'<li class="'+(o.state==='dead'||o.state==='failed'?'pd-bad':'pd-warn')+'"><span><b>'+esc(queues[o.queue]||o.queue)+'</b><small>'+esc(states[o.state]||o.state)+'</small></span><strong>'+pdNumber(o.count)+'</strong></li>').join('')+'</ol>':
  '<p class="pd-empty pd-healthy">'+icon('check')+sv('كل الطوابير سليمة. لا عناصر تحتاج مراجعة.','All queues are healthy. Nothing to review.')+'</p>';
 return '<article class="pd-card pd-ops"><div class="pd-card-head"><div><h2>'+sv('صحة التشغيل','System health')+'</h2><p>'+sv('عناصر الطوابير التي تحتاج مراجعة','Queue items that need review')+'</p></div>'+providerLink('operations',sv('فتح','Open'))+'</div>'+body+'</article>';
}
function pdNavCounts(att){
 for(const [key,count] of [['support',att.support.count],['operations',att.failures.count],['commerce',att.registrations.count+att.paused.count],['integrations',att.channels.count]]){
  const link=document.querySelector('#workspace-nav [data-nav="'+key+'"]');
  if(!link)continue;
  link.querySelector('.ws-nav-count')?.remove();
  const title=link.querySelector('.ws-nav-text')?.textContent||'';
  link.setAttribute('aria-label',count?title+' ('+pdNumber(count)+')':title);
  if(count)link.insertAdjacentHTML('beforeend','<span class="ws-nav-count">'+pdNumber(count)+'</span>');
 }
}
async function providerOverview(main,days=Number(sessionStorage.getItem('labbily.provider.days'))||30){
 const data=await api('/admin/dashboard?days='+days),k=data.kpis;
 const periods=[[7,sv('7 أيام','7 days')],[30,sv('30 يومًا','30 days')],[90,sv('90 يومًا','90 days')]];
 const controls='<div class="pd-tools"><div class="pd-period" role="group" aria-label="'+sv('الفترة','Period')+'">'+periods.map(([value,label])=>'<button type="button" class="outline small" data-days="'+value+'" aria-pressed="'+(value===data.period.days)+'">'+label+'</button>').join('')+'</div>'+providerLink('tenants',sv('الشركات','Companies'))+'</div>';
 const period=sv('مقابل الفترة السابقة','vs previous period');
 main.innerHTML=heading(sv('مركز إدارة المنصة','Provider console'),sv('ما يحتاج إجراءك، واتجاه المنصة، والشركات في مكان واحد.','What needs you, how the platform is trending, and your companies in one place.'),controls)+
  '<div class="pd-home">'+pdAttention(data.attention)+
  '<section class="pd-kpis" aria-label="'+sv('المؤشرات','Key figures')+'">'+
   pdKpi('companies','c1','organization',sv('الشركات النشطة','Active companies'),pdNumber(k.companies.value),pdDelta(k.companies.series.at(-1),k.companies.previous),sv('من أصل ','of ')+pdNumber(k.companies.total)+sv('',' total'),k.companies.series)+
   pdKpi('new_companies','c2','plus',sv('شركات جديدة','New companies'),pdNumber(k.new_companies.value),pdDelta(k.new_companies.value,k.new_companies.previous),period,k.new_companies.series,'bars')+
   pdKpi('messages','c3','messages',sv('الرسائل','Messages'),pdNumber(k.messages.value),pdDelta(k.messages.value,k.messages.previous),period,k.messages.series)+
   pdKpi('ai_cost','c4','ai-assistant',sv('تكلفة الذكاء الاصطناعي','AI cost'),pdMoney(k.ai_cost.value),pdDelta(k.ai_cost.value,k.ai_cost.previous,{higherIsBad:true}),k.ai_cost.top?sv('الأعلى: ','Top: ')+esc(k.ai_cost.top.name):sv('تقدير الاستخدام','Usage estimate'),k.ai_cost.series)+
  '</section><div class="pd-row">'+pdTrend(data)+pdRing(data.subscriptions)+'</div><div class="pd-row pd-row-wide">'+pdCompanies(data.companies)+pdOperations(data.operations)+'</div></div>';
 pdNavCounts(data.attention);
 main.querySelectorAll('[data-days]').forEach(button=>button.onclick=()=>{
  sessionStorage.setItem('labbily.provider.days',button.dataset.days);
  providerOverview(main,Number(button.dataset.days)).then(()=>main.querySelector('[data-days="'+button.dataset.days+'"]')?.focus());
 });
}

// Provider companies page (2026-12-18 design): list with summary, tabs, search, plan filter and sort,
// and a company page with tabs, from /admin/companies and /admin/companies/{id}.
const pcStatus=()=>({active:[sv('نشطة','Active'),'pc-ok'],setup:[sv('قيد الإعداد','Setting up'),'pc-warn'],suspended:[sv('معلّقة','Suspended'),'pc-bad']});
const pcReasons=()=>({channels:sv('قناة تحتاج إعادة ربط','A channel needs reconnecting'),paused:sv('اشتراك موقوف','Subscription paused'),support:sv('تذاكر دعم مفتوحة','Open support tickets')});
const pcHref=(params={})=>'/provider/tenants?'+new URLSearchParams({lang:LANG,...params});
function pcPill(status){const [label,tone]=pcStatus()[status]||[status,'pc-flat'];return '<span class="pc-pill '+tone+'">'+esc(label)+'</span>'}
function pcAvatar(name,id,large){let hash=0;for(const ch of id)hash=(hash*31+ch.charCodeAt(0))%4;return '<span class="pc-avatar pc-tone-'+(hash+1)+(large?' pc-avatar-lg':'')+'" aria-hidden="true">'+esc((name||'?').trim()[0]||'?')+'</span>'}
function pcPlan(c){
 if(c.subscription==='none')return '<span class="pd-muted">'+sv('بلا اشتراك','No subscription')+'</span>';
 return esc(c.plan)+'<small>'+(c.subscription==='trial'?sv('تجريبية','Trial'):sv('موقوفة','Paused'))+'</small>';
}
function pcLogos(channels){
 if(!channels.length)return '<span class="pd-muted">'+sv('لا قنوات','No channels')+'</span>';
 return '<span class="pd-chans">'+channels.map(key=>'<span class="pd-chan" title="'+esc(channelLogoTitles[key]||key)+'">'+channelLogo(key)+'</span>').join('')+
  '<span class="visually-hidden">'+esc(channels.map(key=>channelLogoTitles[key]||key).join(', '))+'</span></span>';
}
function pcSpark(series){
 const max=Math.max(1,...series),w=72,h=22,step=series.length>1?w/(series.length-1):w;
 const points=series.map((v,i)=>(i*step).toFixed(1)+','+(h-2-(v/max)*(h-4)).toFixed(1)).join(' ');
 return '<svg class="pc-spark" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'" aria-hidden="true" focusable="false"><polyline points="'+points+'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>';
}
function pcMeter(label,used,limit,display){
 const text=display||(pdNumber(used)+' / '+pdNumber(limit));
 return '<div class="pc-meter"><div><span>'+label+'</span><b>'+text+'</b></div>'+(limit>0?'<progress max="'+limit+'" value="'+Math.min(used,limit)+'" aria-label="'+esc(label)+'"></progress>':'')+'</div>';
}

async function providerTenantsView(main){
 const id=new URLSearchParams(location.search).get('company');
 if(id)return providerCompanyView(main,id);
 const data=await api('/admin/companies'),all=data.companies,s=data.summary;
 const state={tab:'all',query:'',plan:'',sort:'activity'};
 const tabs=[['all',sv('الكل','All'),s.total],['active',sv('نشطة','Active'),s.active],['setup',sv('قيد الإعداد','Setting up'),s.setup],['attention',sv('تحتاج إجراء','Needs action'),s.attention],['suspended',sv('معلّقة','Suspended'),s.suspended]];
 const plans=[...new Set(all.map(c=>c.plan).filter(Boolean))].sort();
 const card=(label,value,pill,tone)=>'<div class="pc-sum"><div><span>'+label+'</span><strong>'+pdNumber(value)+'</strong></div>'+(pill?'<span class="pc-pill '+tone+'">'+pill+'</span>':'')+'</div>';
 const activeShare=s.total?Math.round(s.active/s.total*100):0;
 main.innerHTML=heading(sv('الشركات','Companies'),sv('كل الشركات على المنصة: حالتها وقنواتها واستهلاكها في آخر 30 يومًا.','Every company on the platform: status, channels and the last 30 days of usage.'),button('add-tenant',sv('+ إضافة شركة','+ Add company')))+
  '<div class="pc-page"><div class="pc-summary">'+
   card(sv('كل الشركات','All companies'),s.total,s.new_month?'+'+pdNumber(s.new_month)+' '+sv('هذا الشهر','this month'):'','pc-ok')+
   card(sv('نشطة','Active'),s.active,s.total?pdNumber(activeShare)+'%':'','pc-ok')+
   card(sv('قيد الإعداد','Setting up'),s.setup,'','')+
   card(sv('تحتاج إجراء','Needs action'),s.attention,s.attention?sv('راجعها','Review'):'',s.attention?'pc-bad':'')+
  '</div><section class="pc-card" aria-label="'+sv('قائمة الشركات','Company list')+'"><div class="pc-bar">'+
   '<div class="pc-tabs" role="group" aria-label="'+sv('تصفية حسب الحالة','Filter by status')+'">'+tabs.map(([key,label,count])=>'<button type="button" data-pc-tab="'+key+'" aria-pressed="'+(key==='all')+'"'+(key==='attention'&&count?' class="pc-tab-alert"':'')+'>'+label+' <span class="pc-count">'+pdNumber(count)+'</span></button>').join('')+'</div>'+
   '<label class="pc-search">'+icon('search')+'<input type="search" id="pc-search" placeholder="'+sv('ابحث باسم الشركة أو المعرّف','Search by company name or ID')+'" aria-label="'+sv('ابحث باسم الشركة أو المعرّف','Search by company name or ID')+'"></label>'+
   '<select id="pc-plan" aria-label="'+sv('الخطة','Plan')+'"><option value="">'+sv('كل الخطط','All plans')+'</option>'+plans.map(p=>'<option value="'+esc(p)+'">'+esc(p)+'</option>').join('')+'<option value="-">'+sv('بلا اشتراك','No subscription')+'</option></select>'+
   '<select id="pc-sort" aria-label="'+sv('الترتيب','Sort')+'"><option value="activity">'+sv('آخر نشاط','Last activity')+'</option><option value="messages">'+sv('الأكثر رسائل','Most messages')+'</option><option value="cost">'+sv('الأعلى تكلفة ذكاء','Highest AI cost')+'</option><option value="newest">'+sv('الأحدث','Newest')+'</option><option value="name">'+sv('الاسم','Name')+'</option></select>'+
  '</div><div class="pc-table" role="region" tabindex="0" aria-label="'+sv('قائمة الشركات','Company list')+'"><table><thead><tr><th scope="col">'+sv('الشركة','Company')+'</th><th scope="col">'+sv('الحالة','Status')+'</th><th scope="col">'+sv('الاشتراك','Subscription')+'</th><th scope="col">'+sv('القنوات','Channels')+'</th><th scope="col">'+sv('المستخدمون','Users')+'</th><th scope="col">'+sv('الرسائل · 30 يومًا','Messages · 30 days')+'</th><th scope="col">'+sv('تكلفة الذكاء','AI cost')+'</th><th scope="col">'+sv('آخر نشاط','Last activity')+'</th></tr></thead><tbody id="pc-rows"></tbody></table></div>'+
  '<p class="pc-foot" id="pc-foot" role="status"></p></section></div>';
 main.querySelector('#add-tenant').onclick=addTenantDialog;
 const reasons=pcReasons();
 const row=c=>'<tr'+(c.attention.length?' class="pc-flag"':'')+'><th scope="row"><span class="pd-company">'+pcAvatar(c.name,c.id)+'<span><a href="'+esc(pcHref({company:c.id}))+'" data-company="'+esc(c.id)+'">'+esc(c.name)+'</a>'+
  (c.attention.length?'<small class="pc-reason">'+'<span class="pc-dot" aria-hidden="true"></span>'+esc(c.attention.map(code=>reasons[code]).join(' · '))+'</small>':'<small dir="ltr">'+esc(c.id)+'</small>')+'</span></span></th>'+
  '<td>'+pcPill(c.status)+'</td><td class="pc-plan">'+pcPlan(c)+'</td><td>'+pcLogos(c.channels)+'</td><td class="pc-num">'+pdNumber(c.users)+'</td>'+
  '<td><span class="pc-trend">'+pcSpark(c.series)+'<b class="pc-num">'+pdNumber(c.messages)+'</b></span></td><td class="pc-num">'+pdMoney(c.ai_cost)+'</td><td class="pd-muted">'+esc(pdAgo(c.last_activity))+'</td></tr>';
 const sorters={activity:(a,b)=>(b.last_activity||0)-(a.last_activity||0),messages:(a,b)=>b.messages-a.messages,cost:(a,b)=>Number(b.ai_cost)-Number(a.ai_cost),
  newest:(a,b)=>b.created_at.localeCompare(a.created_at),name:(a,b)=>a.name.localeCompare(b.name,pdLocale())};
 const render=()=>{
  const q=state.query.trim().toLowerCase();
  const shown=all.filter(c=>(state.tab==='all'||(state.tab==='attention'?c.attention.length>0:c.status===state.tab))&&
   (!state.plan||(state.plan==='-'?c.subscription==='none':c.plan===state.plan))&&(!q||c.name.toLowerCase().includes(q)||c.id.toLowerCase().includes(q))).sort(sorters[state.sort]);
  main.querySelector('#pc-rows').innerHTML=shown.length?shown.map(row).join(''):'<tr><td colspan="8" class="pc-none">'+(all.length?sv('لا توجد شركات مطابقة','No matching companies'):sv('لا توجد شركات بعد. أضف أول شركة.','No companies yet. Add the first one.'))+'</td></tr>';
  main.querySelector('#pc-foot').textContent=sv('عرض '+pdNumber(shown.length)+' من '+pdNumber(all.length)+' شركة','Showing '+pdNumber(shown.length)+' of '+pdNumber(all.length)+' companies');
 };
 main.querySelectorAll('[data-pc-tab]').forEach(control=>control.onclick=()=>{state.tab=control.dataset.pcTab;main.querySelectorAll('[data-pc-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b===control)));render()});
 main.querySelector('#pc-search').oninput=event=>{state.query=event.target.value;render()};
 main.querySelector('#pc-plan').onchange=event=>{state.plan=event.target.value;render()};
 main.querySelector('#pc-sort').onchange=event=>{state.sort=event.target.value;render()};
 // The whole row opens the company; the name stays the real link for keyboard and screen readers.
 main.querySelector('#pc-rows').onclick=event=>{if(event.target.closest('a'))return;event.target.closest('tr')?.querySelector('a[data-company]')?.click()};
 render();
}

const pcSources=()=>({zernio:sv('عبر Zernio','Through Zernio'),meta:sv('ربط Meta المباشر','Direct Meta connection'),direct:sv('ربط مباشر','Direct connection')});
const pcStates=()=>({verified:[sv('يعمل','Working'),'pc-ok'],active:[sv('يعمل','Working'),'pc-ok'],unverified:[sv('بانتظار التحقق','Awaiting verification'),'pc-warn'],reauthorize:[sv('إعادة تفويض','Reauthorize'),'pc-bad']});
const pcActions=()=>({'tenant.status':sv('تغيير حالة الشركة','Company status changed'),'tenant.created':sv('إنشاء الشركة','Company created'),'agent.policy.updated':sv('تحديث حدود الذكاء','AI limits updated'),'provider.integration.created':sv('إضافة قناة','Channel added')});
function pcChannels(d,full){
 const states=pcStates(),sources=pcSources(),broken=d.channels.filter(c=>c.state==='reauthorize');
 const rows=d.channels.map(c=>{const [label,tone]=states[c.state]||[c.state,'pc-flat'];return '<li><span class="pd-chan pc-chan-lg">'+channelLogo(c.channel)+'</span><span><b>'+esc(channelLogoTitles[c.channel]||c.channel)+' · <bdi>'+esc(c.label)+'</bdi></b><small>'+sources[c.source]+'</small></span><span class="pc-pill '+tone+'">'+esc(label)+'</span></li>'}).join('');
 return '<article class="pc-card pc-section"><div class="pc-section-head"><h2>'+sv('القنوات','Channels')+'</h2>'+providerLink('integrations',sv('إدارة الظهور','Manage visibility'))+'</div>'+
  (broken.length?'<p class="pc-alert" role="note">'+'<span class="pc-dot" aria-hidden="true"></span>'+sv(broken.length+' قناة تحتاج إعادة تفويض. الرسائل الجديدة متوقفة عليها حتى يعيد مدير الشركة الربط.',broken.length+' channel(s) need reauthorizing. New messages stop on them until the company admin reconnects.')+'</p>':'')+
  (rows?'<ul class="pc-list">'+rows+'</ul>':'<p class="pc-none">'+sv('لم تربط الشركة أي قناة بعد.','The company has not connected a channel yet.')+'</p>')+
  '<div class="pc-visibility"><span>'+sv('الظهور لهذه الشركة','Visible to this company')+'</span><span class="pc-chip">'+(d.visibility.meta?sv('ربط Meta المباشر: ظاهر','Direct Meta: shown'):sv('ربط Meta المباشر: مخفي للربط الجديد','Direct Meta: hidden for new connections'))+'</span><span class="pc-chip">'+(d.visibility.zernio?sv('قنوات Zernio: ظاهرة','Zernio channels: shown'):sv('قنوات Zernio: مخفية','Zernio channels: hidden'))+'</span></div>'+
  (full?'':'')+'</article>';
}
function pcLimits(d,id){
 const k=d.kpis,sub=d.subscription;
 const plan=sub.status==='none'?sv('بلا اشتراك','No subscription'):esc(sub.plan)+' · '+(sub.status==='trial'?sv('تجريبية','Trial'):sv('موقوفة','Paused'));
 return '<article class="pc-card pc-section"><div class="pc-section-head"><h2>'+sv('الاشتراك والحدود','Subscription and limits')+'</h2>'+providerLink('commerce',sv('الفوترة','Billing'),{workspace:id})+'</div>'+
  '<dl class="pc-facts"><div><dt>'+sv('الخطة','Plan')+'</dt><dd>'+plan+'</dd></div></dl>'+
  pcMeter(sv('المقاعد','Seats'),k.seats.used,k.seats.limit)+
  pcMeter(sv('تشغيلات الذكاء هذا الشهر','AI runs this month'),k.ai_runs.used,k.ai_runs.limit)+
  (sub.message_limit>0?pcMeter(sv('الرسائل هذا الشهر','Messages this month'),k.month_messages,sub.message_limit):pcMeter(sv('الرسائل هذا الشهر','Messages this month'),k.month_messages,0,pdNumber(k.month_messages)))+
  '</article>';
}
function pcEvents(d,limit){
 const actions=pcActions(),items=d.events.slice(0,limit);
 return '<article class="pc-card pc-section"><div class="pc-section-head"><h2>'+sv('آخر إجراءات المزود','Recent provider actions')+'</h2>'+providerLink('audit',sv('كل السجل','Full log'))+'</div>'+
  (items.length?'<ol class="pc-timeline">'+items.map(e=>'<li><span>'+esc(actions[e.action]||e.action)+(e.actor_name?'<small>'+esc(e.actor_name)+'</small>':'')+'</span><time datetime="'+esc(e.created_at)+'">'+esc(pdAgo(Date.parse(e.created_at)/1000))+'</time></li>').join('')+'</ol>':
   '<p class="pc-none">'+sv('لا إجراءات مسجلة على هذه الشركة بعد.','No actions recorded on this company yet.')+'</p>')+'</article>';
}
async function pcUsers(panel,id,name,main,current){
 const users=await api('/admin/workspaces/'+encodeURIComponent(id)+'/members');
 // A slower response must not replace a section the provider has already switched to.
 if(!panel.isConnected||!current())return;
 panel.innerHTML='<article class="pc-card pc-section"><div class="pc-section-head"><h2>'+sv('المستخدمون والأدوار','Users and roles')+'</h2>'+button('pc-manage-users',sv('إدارة المستخدمين','Manage users'),'light small')+'</div>'+
  (users.length?'<ul class="pc-list">'+users.map(m=>'<li><span class="pc-avatar pc-tone-2" aria-hidden="true">'+esc((m.name||'?').trim()[0]||'?')+'</span><span><b><bdi>'+esc(m.name)+'</bdi></b><small><bdi dir="ltr">'+esc(m.email)+'</bdi></small></span><span class="pc-chip">'+esc(labels[m.role]||m.role)+'</span><span class="pc-pill '+(m.active?'pc-ok':'pc-flat')+'">'+(m.active?sv('نشط','Active'):sv('موقوف','Disabled'))+'</span></li>').join('')+'</ul>':
   '<p class="pc-none">'+sv('لا مستخدمين بعد.','No users yet.')+'</p>')+'</article>';
 panel.querySelector('#pc-manage-users').onclick=()=>providerMembers(main,id,name);
}
async function providerCompanyView(main,id){
 const d=await api('/admin/companies/'+encodeURIComponent(id)),c=d.company,k=d.kpis;
 const broken=d.channels.filter(x=>x.state==='reauthorize').length;
 const tabs=[['overview',sv('نظرة عامة','Overview')],['users',sv('المستخدمون والأدوار','Users and roles')],['channels',sv('القنوات','Channels'),broken],['subscription',sv('الاشتراك والاستهلاك','Subscription and usage')],['ai',sv('الذكاء الاصطناعي','AI')],['audit',sv('سجل التدقيق','Audit log')]];
 // The open section lives in the URL, so a save (which re-renders the view) and a reload keep it.
 const requested=new URLSearchParams(location.search).get('tab'),initial=tabs.some(t=>t[0]===requested)?requested:'overview';
 const created=new Intl.DateTimeFormat(pdLocale(),{dateStyle:'medium'}).format(new Date(c.created_at));
 const figure=(label,value,extra='')=>'<div><span>'+label+'</span><strong class="pc-num">'+value+'</strong>'+extra+'</div>';
 main.innerHTML='<div class="pc-page"><a class="pc-back" href="'+esc(pcHref())+'">'+icon('arrow')+'<span>'+sv('كل الشركات','All companies')+'</span></a>'+
  '<section class="pc-card pc-head"><div class="pc-identity">'+pcAvatar(c.name,c.id,true)+'<div><h1>'+esc(c.name)+' '+pcPill(c.status)+'</h1><p class="pc-meta"><span dir="ltr">'+esc(c.id)+'</span><span>'+sv('أنشئت ','Created ')+esc(created)+'</span>'+
   (c.owner?'<span>'+sv('المدير: ','Admin: ')+'<bdi>'+esc(c.owner)+'</bdi></span>':'')+'</p></div><div class="pc-actions">'+providerLink('audit',sv('سجل التدقيق','Audit log'))+button('pc-status',sv('تغيير الحالة','Change status'),c.status==='suspended'?'light':'light pc-danger')+'</div></div>'+
  '<div class="pc-figures">'+figure(sv('الرسائل · 30 يومًا','Messages · 30 days'),pdNumber(k.messages.value),pdDelta(k.messages.value,k.messages.previous))+
   figure(sv('المحادثات المفتوحة','Open conversations'),pdNumber(k.open_conversations))+
   figure(sv('تكلفة الذكاء · 30 يومًا','AI cost · 30 days'),pdMoney(k.ai_cost))+
   figure(sv('المستخدمون','Users'),pdNumber(k.seats.used),'<small>'+sv('من '+pdNumber(k.seats.limit)+' مقعدًا','of '+pdNumber(k.seats.limit)+' seats')+'</small>')+'</div>'+
  '<div class="pc-tablist" role="tablist" aria-label="'+sv('أقسام الشركة','Company sections')+'">'+tabs.map(([key,label,count])=>'<button type="button" role="tab" id="pc-tab-'+key+'" aria-controls="pc-panel" aria-selected="'+(key===initial)+'" tabindex="'+(key===initial?0:-1)+'" data-pc-section="'+key+'">'+label+(count?' <span class="pc-count pc-count-alert">'+pdNumber(count)+'</span>':'')+'</button>').join('')+'</div></section>'+
  '<div id="pc-panel" role="tabpanel" aria-labelledby="pc-tab-'+initial+'" tabindex="0"></div></div>';
 main.querySelector('#pc-status').onclick=()=>tenantStatusDialog(c);
 const panel=main.querySelector('#pc-panel');
 let shown=0;
 const show=key=>{
  const turn=++shown;
  panel.setAttribute('aria-labelledby','pc-tab-'+key);
  if(key==='overview')panel.innerHTML='<div class="pc-grid">'+pcChannels(d)+'<div class="pc-stack">'+pcLimits(d,id)+pcEvents(d,5)+'</div></div>';
  else if(key==='channels')panel.innerHTML=pcChannels(d,true);
  else if(key==='subscription')panel.innerHTML=pcLimits(d,id);
  else if(key==='ai')panel.innerHTML='<article class="pc-card pc-section"><div class="pc-section-head"><h2>'+sv('الذكاء الاصطناعي','AI')+'</h2>'+providerLink('agentpolicy',sv('حدود الذكاء','AI limits'),{workspace:id})+'</div><dl class="pc-facts"><div><dt>'+sv('التكلفة التقديرية · 30 يومًا','Estimated cost · 30 days')+'</dt><dd class="pc-num">'+pdMoney(k.ai_cost)+'</dd></div></dl>'+pcMeter(sv('تشغيلات الذكاء هذا الشهر','AI runs this month'),k.ai_runs.used,k.ai_runs.limit)+'</article>';
  else if(key==='audit')panel.innerHTML=pcEvents(d,20);
  else if(key==='users'){panel.innerHTML='<p class="pc-none">'+sv('جارٍ التحميل…','Loading…')+'</p>';pcUsers(panel,id,c.name,main,()=>turn===shown).catch(error=>{if(error.name!=='AbortError')toast(serviceError(error))})}
 };
 const tabButtons=[...main.querySelectorAll('[data-pc-section]')];
 const select=(control,focus)=>{
  tabButtons.forEach(b=>{const on=b===control;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1});
  if(focus)control.focus();
  const key=control.dataset.pcSection,url=new URL(location.href);
  if(key==='overview')url.searchParams.delete('tab');else url.searchParams.set('tab',key);
  history.replaceState(history.state,'',url);
  show(key);
 };
 tabButtons.forEach((control,i)=>{
  control.onclick=()=>select(control);
  control.onkeydown=event=>{
   const forward=document.dir==='rtl'?'ArrowLeft':'ArrowRight',back=document.dir==='rtl'?'ArrowRight':'ArrowLeft';
   const next={[forward]:i+1,[back]:i-1,Home:0,End:tabButtons.length-1}[event.key];
   if(next===undefined)return;event.preventDefault();select(tabButtons[(next+tabButtons.length)%tabButtons.length],true);
  };
 });
 show(initial);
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
