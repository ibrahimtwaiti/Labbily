// R2 prototype: injects the shared product window into [data-app]. Exploration only; synthetic data.
const SYMBOL = '../../../../../../marketing/assets/brand/symbol.svg';
const rows = [
  ['ن', '', 'نورة', 'مرحبًا، أريد تعديل موعد الاستلام…', '10:42', '1', 'new', 'جديدة', 'live'],
  ['م', 'g', 'متجر الريحان', 'تم التحويل، شكرًا لكم', '10:31', '', 'pay', 'بانتظار الدفع', 'sel'],
  ['خ', 'p', 'خالد', 'هل يتوفر مقاس أكبر؟', '10:18', '2', 'int', 'مهتم', ''],
  ['س', 'o', 'سلمى', 'متى يصل الطلب؟', '09:56', '', 'cust', 'عميل', ''],
  ['ف', '', 'فهد', 'أرسلت لكم صورة الفاتورة', '09:40', '', 'int', 'مهتم', ''],
];
const row = r => `<div class="row ${r[8]}"><span class="av ${r[1]}">${r[0]}<span class="ch"></span></span>
  <div><b>${r[2]}</b><p>${r[3]}</p><span class="pill ${r[6]}">${r[7]}</span></div>
  <div class="meta"><span>${r[4]}</span>${r[5] ? `<span class="unread">${r[5]}</span>` : ''}<span class="av sm">ر</span></div></div>`;
const app = `<div class="app" role="img" aria-label="محاكاة صندوق وارد لبيلي ببيانات مصطنعة">
 <div class="rail"><img src="${SYMBOL}" alt=""><i></i><i class="on"></i><i></i><i></i><i></i><i></i></div>
 <div class="list"><div class="list-h">المحادثات <span class="count">13</span></div><div class="search">البحث في المحادثات</div>${rows.map(row).join('')}</div>
 <div class="thread"><div class="th-h"><span class="av">ن<span class="ch"></span></span><div class="who"><b>نورة</b><small>واتساب · منذ دقيقتين</small></div>
   <span class="pill new">جديدة</span><span class="owner"><span class="av sm">ر</span>ريم</span></div>
  <div class="msgs"><div class="bubble">مرحبًا، أريد تعديل موعد استلام الطلب إلى الخميس.<time>10:42</time></div>
   <div class="event"><span class="sig"></span>أُسندت تلقائيًا إلى ريم · الأقل انشغالًا (3 من 8)</div>
   <div class="note"><span class="tag">ملاحظة داخلية · لا يراها العميل</span><span class="mention">@سارة</span> هل موعد الخميس متاح في الفرع؟</div>
   <div class="bubble out">أهلًا نورة، عدّلنا الموعد إلى الخميس من 4 إلى 6 مساءً.<time>10:47</time></div></div>
  <div class="composer"><span class="seg"><span class="on">رد</span><span>ملاحظة</span></span>اكتب ردًا…</div></div>
 <div class="details"><div style="display:flex;gap:10px;align-items:center"><span class="av">ن</span><div><h4>نورة</h4><span class="sim">عميلة منذ مارس</span></div></div>
  <dl class="kv"><dt>القناة</dt><dd>واتساب</dd><dt>المرحلة</dt><dd><span class="pill new">جديد</span></dd><dt>المسؤول</dt><dd>ريم</dd><dt>هدف الرد</dt><dd>15 دقيقة</dd></dl>
  <div class="card-mini"><b>متابعة مجدولة</b><span class="sim">الخميس 3:30 م · تأكيد الاستلام</span></div></div>
</div>`;
document.querySelectorAll('[data-app]').forEach(el => { el.innerHTML = app; });
