// Channel status from src/channels.json. Code readiness is kept apart from
// commercial availability, which is shown only with an approved announcement.
import { readFileSync } from 'node:fs';
import { t, esc, icon, ctaBand, pageHead } from '../site.mjs';
import { channelNetwork, channelSummary } from '../showcase.mjs';

export const data = JSON.parse(readFileSync(new URL('../channels.json', import.meta.url), 'utf8'));

export const meta = c => ({
  title: t(c.lang, 'القنوات | لبيلي', 'Channels | Labbily'),
  description: t(c.lang, 'حالة كل قناة مراسلة في لبيلي كما هي فعلًا: ما هو جاهز في المنصة، وما ينتظر موافقة، وما لم تُعلن إتاحته بعد.', 'The actual status of each messaging channel in Labbily: what is built, what awaits approval, and what has not been announced.'),
});

const STATUS = {
  ready: ['مدعومة في المنصة', 'Built into the platform'],
  local: ['مبنية، بانتظار التحقق من الحساب', 'Built; needs account verification'],
  blocked: ['بانتظار موافقة المنصة', 'Awaiting platform approval'],
  not_messaging: ['لا تدعم المراسلة', 'No messaging'],
};

/** Renders the channel list; exported so tests can render edge cases. */
export function channelList(c, channels) {
  const L = (ar, en) => t(c.lang, ar, en);
  const available = channels.filter(ch => ch.commercial === 'available');
  const notice = available.length
    ? ''
    : `<div class="notice" role="note">${icon(c, 'clock')}<p>${L('لم نعلن بعد الإتاحة التجارية لأي قناة. ما يلي يصف ما بُني في المنصة وحدوده الحالية. اطلب الوصول لمعرفة ما يمكن تفعيله لمساحتك.', 'We have not announced commercial availability for any channel yet. Below is what is built into the platform and its current limits. Request access to find out what can be turned on for your workspace.')}</p></div>`;
  if (!channels.length) {
    return `${notice}<p class="empty" data-channels-empty>${L('لا توجد قنوات موثقة لعرضها الآن.', 'There are no documented channels to show right now.')}</p>`;
  }
  const lang = name => (/[\u0600-\u06FF]/.test(name) ? 'ar' : 'en');
  const head = [L('القناة', 'Channel'), L('ما تفعله في لبيلي', 'What it does in Labbily'), L('في المنصة', 'In the platform'), L('الإتاحة التجارية', 'Commercial availability')];
  // Explicit roles keep table semantics when the narrow layout restyles rows as blocks.
  // what the channel can carry, from the same fields the channel network uses (never private messages it lacks)
  const caps = ch => {
    const list = [];
    if (ch.private) list.push(L('رسائل خاصة', 'Private messages'));
    if (ch.public === 'replies') list.push(L('ردود علنية يعتمدها موظف', 'Public replies a person approves'));
    if (ch.public === 'comments') list.push(L('تعليقات علنية منفصلة', 'Separate public comments'));
    if (ch.public === 'reviews') list.push(L('تقييمات وردود علنية', 'Reviews and public replies'));
    if (ch.followups) list.push(L('متابعات ذكية', 'Smart follow-ups'));
    if (!list.length) list.push(L('إحالة فقط', 'Referral only'));
    return `<ul class="channel__caps" aria-label="${L('ما تدعمه القناة', 'What the channel supports')}">${list.map(x => `<li>${x}</li>`).join('')}</ul>`;
  };
  const row = ch => `<tr class="channel" role="row" data-channel="${esc(ch.id)}">
        <th scope="row" role="rowheader" class="channel__name" lang="${lang(ch.name[c.lang])}">${esc(ch.name[c.lang])}</th>
        <td role="cell" data-label="${esc(head[1])}"><p class="channel__text">${esc(ch.text[c.lang])}</p>${caps(ch)}${ch.limit ? `<p class="channel__limit">${esc(ch.limit[c.lang])}</p>` : ''}</td>
        <td role="cell" data-label="${esc(head[2])}"><span class="status status--${esc(ch.code)}">${esc(L(...STATUS[ch.code]))}</span></td>
        <td role="cell" data-label="${esc(head[3])}">${ch.commercial === 'available' ? L('متاحة', 'Available') : L('لم تُعلن بعد', 'Not announced yet')}</td>
      </tr>`;
  const group = (list, title) => (list.length ? `<tbody role="rowgroup"><tr class="channels__group" role="row"><th colspan="4" scope="colgroup" role="columnheader">${title}</th></tr>${list.map(row).join('')}</tbody>` : '');
  const ready = channels.filter(ch => ch.code === 'ready');
  const built = channels.filter(ch => ch.code === 'local' || ch.code === 'blocked');
  const other = channels.filter(ch => !['ready', 'local', 'blocked'].includes(ch.code));
  return `${notice}
  <table class="channels" role="table">
    <caption class="visually-hidden">${L('حالة كل قناة في لبيلي', 'Status of each channel in Labbily')}</caption>
    <thead role="rowgroup"><tr role="row">${head.map(h => `<th scope="col" role="columnheader">${h}</th>`).join('')}</tr></thead>
    ${group(ready, L('جاهزة في المنصة', 'Built into the platform'))}
    ${group(built, L('مبنية ولم تُشغَّل بعد', 'Built, not live yet'))}
    ${group(other, L('لا تدعم المراسلة', 'No messaging'))}
  </table>`;
}

export function body(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  const day = `<time datetime="${esc(data.reviewed)}" dir="ltr">${esc(data.reviewed)}</time>`;
  return `${pageHead(c, {
    title: L('القنوات كما هي فعلًا', 'Channels, as they actually are'),
    lede: L('تصل رسائل القنوات المربوطة إلى صندوق وارد واحد. نعرض هنا حالة كل قناة دون مبالغة.', 'Messages from connected channels arrive in one inbox. Here is the status of each channel, without overstatement.'),
  })}
<section class="section band--night channels-band cn-page" aria-label="${L('أين تصل رسائل كل قناة', 'Where each channel’s messages land')}" data-scene>
  <div class="wrap"><figure class="channels-band__net"><p class="visually-hidden">${esc(channelSummary(c, data))}</p>${channelNetwork(c, data)}</figure></div>
</section>
<section class="section" aria-label="${L('حالة القنوات', 'Channel status')}">
  <div class="wrap channels-wrap">
    ${channelList(c, data.channels)}
    <p class="fine">${L(`آخر مراجعة: ${day}. أسماء القنوات علامات تجارية لأصحابها، ولا تعني شراكة.`, `Last reviewed: ${day}. Channel names are trademarks of their owners and do not imply partnership.`)}</p>
  </div>
</section>
${ctaBand(c, {
  title: L('اعرف ما يمكن تفعيله لفريقك', 'Find out what can be turned on for your team'),
  text: L('اطلب الوصول من تطبيق لبيلي وسنوضح لك القنوات المتاحة لمساحتك.', 'Request access in the Labbily app and we will tell you which channels are available for your workspace.'),
  demoHref: './#story',
})}`;
}
