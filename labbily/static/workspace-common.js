'use strict';
const sl={new:['جديد','New'],in_progress:['قيد المعالجة','In progress'],waiting_customer:['بانتظار العميل','Waiting for customer'],waiting_internal:['بانتظار القسم','Waiting for team'],resolved:['محلول','Resolved'],closed:['مغلق','Closed'],queued:['في طابور الإرسال','Queued'],accepted:['قُبل لدى المزود','Provider accepted'],delivered:['تم التسليم','Delivered'],read:['مقروء','Read'],unknown:['نتيجة غير معروفة','Outcome unknown'],blocked:['متوقف','Blocked'],unverified:['يلزم فحص الربط','Check required'],verified:['تم التحقق من الحساب','Asset verified'],awaiting_approval:['بانتظار اعتماد المنصة','Awaiting approval'],referral_only:['إحالة فقط','Referral only'],reauthorize:['يلزم إعادة التفويض','Reauthorization required'],internal:['ملاحظة داخلية','Internal note'],received:['واردة','Received'],failed:['فشل','Failed'],sent:['أُرسلت','Sent'],retry:['إعادة محاولة','Retry']};
const ss=x=>esc(sl[x]?sv(...sl[x]):x);
const serviceErrors={contact_phone_required:['أضف رقم هاتف صالحًا لجهة الاتصال أولًا.','Add a valid phone number to the contact first.'],channel_cannot_start_conversations:['هذه القناة لا تسمح ببدء محادثة؛ ينتظر الرد رسالة العميل.','This channel cannot start conversations; reply when the customer writes.'],number_linked_to_another_contact:['هذا الرقم مرتبط بجهة اتصال أخرى على هذه القناة.','This number belongs to another contact on this channel.'],campaign_channel_requires_templates:['الحملات متاحة لواتساب بقوالب معتمدة فقط.','Campaigns are available on WhatsApp with approved templates only.'],empty_audience:['لا توجد جهات اتصال مؤهلة في الشريحة.','The segment has no eligible contacts.'],campaign_segment_required:['اختر شريحة للحملة.','Choose a segment for the campaign.'],campaign_already_launched:['أُطلقت الحملة ولا يمكن تعديلها.','The campaign was launched and cannot be edited.'],reply_window_expired_template_required:['انتهت نافذة الرد؛ يلزم قالب واتساب معتمد وموافقة موثقة.','Reply window expired. An approved WhatsApp template and consent are required.'],ticket_changed_reload_before_action:['تغير الطلب. حدّثه قبل الإرسال لحماية عمل الفريق.','Ticket changed. Reload before sending.'],channel_requires_connection_check:['القناة تحتاج إعداد الاعتمادات وفحص الربط أولًا.','Configure credentials and check the connection first.'],channel_credentials_missing:['لم تُضبط بيانات اعتماد القناة في الخادم بعد.','Channel credentials are not configured.'],complete_saved_reply_fields:['أكمل حقول الرد المحفوظ قبل الإرسال.','Complete saved reply placeholders before sending.']};
Object.assign(serviceErrors,{
 last_workspace_admin_required:['يجب إبقاء مدير نشط واحد على الأقل في الشركة.','Keep at least one active workspace administrator.'],
 invalid_openai_price:['أدخل سعرًا عشريًا صالحًا بالدولار لكل مليون رمز.','Enter a valid decimal USD rate per million tokens.'],
 invalid_openai_model:['أدخل معرّفًا صالحًا للنموذج المعتمد.','Enter a valid approved model identifier.'],
 asset_verification_failed:['تعذر مطابقة الحساب لدى Meta. راجع التفويض ثم أعد الفحص.','Meta could not verify this asset. Review authorization and retry.'],
 connection_check_failed:['تعذر إتمام الفحص. أعد المحاولة.','The connection check could not finish. Try again.'],
 facebook_permissions_missing:['صلاحيات الصفحة المطلوبة غير مكتملة. أعد التفويض عبر Meta.','Required Page permissions are missing. Authorize again through Meta.'],
 meta_connection_changed_retry:['تغير الاتصال في أثناء الفحص. أعد المحاولة.','The connection changed during the check. Try again.']
});
function serviceError(e){return serviceErrors[e.message]?sv(...serviceErrors[e.message]):e.message}
// CH-14: readable reason and next step for Meta send errors; the code stays visible for support.
const metaReasons={unsupported_message_type:['نوع الرسالة غير مدعوم لهذا المستلم. أرسل نصًا أو نوعًا مدعومًا.','Message type not supported for this recipient. Send text or a supported type.'],
 recipient_unreachable:['تعذر التسليم للمستلم (قد لا يملك واتساب أو لم يقبل الشروط).','Recipient unreachable (may not use WhatsApp or accept the terms).'],
 account_restricted:['حساب واتساب للأعمال مقيد. راجع جودة الحساب في Meta.','The WhatsApp Business account is restricted. Check account quality in Meta.'],
 payment_issue:['مشكلة في وسيلة الدفع لدى Meta. حدّثها في مدير الأعمال.','Meta payment issue. Update the payment method in Business Manager.'],
 marketing_limit:['حدّ Meta لرسائل التسويق لهذا المستلم. لا تُعد المحاولة الآن.','Meta marketing limit for this recipient. Do not retry now.'],
 recipient_experiment:['المستلم ضمن تجربة لدى Meta تمنع رسائل التسويق.','The recipient is in a Meta experiment that blocks marketing messages.'],
 reply_window_closed:['انتهت نافذة الرد. استخدم قالبًا معتمدًا.','Reply window closed. Use an approved template.'],
 template_parameters:['عدد معاملات القالب غير صحيح.','Template parameter count is wrong.'],
 template_missing:['القالب غير موجود أو غير معتمد بهذه اللغة.','Template missing or not approved in this language.'],
 pair_rate_limit:['رسائل كثيرة لنفس المستلم. ستُعاد المحاولة لاحقًا.','Too many messages to this recipient. It will retry later.'],
 throughput_limit:['تجاوز معدل الإرسال. ستُعاد المحاولة لاحقًا.','Throughput limit reached. It will retry later.'],
 spam_rate_limit:['أوقفت Meta الإرسال مؤقتًا بسبب مؤشرات إزعاج.','Meta paused sending because of spam signals.']};
function metaReason(error){
 const [kind,code]=String(error||'').split(':');
 const known=kind.startsWith('meta_')&&metaReasons[kind.slice(5)];
 return known?sv(...known)+(code?' ('+code+')':''):(error||'—');
}
const epoch=x=>x?date(new Date(x*1000).toISOString()):'—';
const secretField=(name,label)=>`<label class="field">${esc(label)}<input name="${esc(name)}" type="password" maxlength="8192" autocomplete="new-password" placeholder="${sv('اتركه فارغًا للاحتفاظ بالقيمة الحالية','Leave blank to keep current value')}"></label>`;
const riyadhWall=instant=>new Date(new Date(instant).getTime()+3*3600000).toISOString().slice(0,16);
const completionErrors={plan_limit_seats:['بلغت الخطة حد المستخدمين. اختر خطة أعلى أو عطّل مستخدمًا.','Seat limit reached. Upgrade the plan or deactivate a user.'],plan_limit_channels:['بلغت الخطة حد القنوات. ارفع الحد أو افصل قناة.','Channel limit reached. Upgrade or disconnect a channel.'],plan_limit_meta_accounts:['بلغت الخطة حد حسابات Meta.','Meta account limit reached.'],plan_limit_api_requests:['استهلكت حد طلبات API الشهري. اختر خطة أعلى.','Monthly API quota reached. Select a higher plan.'],plan_below_current_usage:['حدود الخطة أقل من استخدام الشركة الحالي.','Plan limits are below current workspace usage.'],verification_expired_or_used:['رابط التحقق منتهي أو مستخدم. اطلب رسالة جديدة.','Verification link expired or already used. Request another email.'],email_provider_not_configured:['خدمة إرسال البريد لم تُهيأ بعد لدى مدير المنصة.','The platform administrator must configure email delivery.'],transfer_last_admin_or_delete_workspace:['انقل الإدارة إلى مستخدم آخر أو اختر حذف الشركة.','Transfer administration to another user or choose workspace deletion.'],password_confirmation_failed:['كلمة المرور غير صحيحة.','Password confirmation failed.'],subscription_paused:['الاشتراك موقوف. تواصل مع مدير المنصة.','Subscription paused. Contact the platform administrator.']};
const previousApi=api;
api=async function(...args){try{return await previousApi(...args)}catch(e){if(completionErrors[e.message])e.message=sv(...completionErrors[e.message]);throw e}};
