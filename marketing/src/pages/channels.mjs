// Channel status from src/channels.json. Code readiness is kept apart from
// commercial availability, which is shown only with an approved announcement.
import { readFileSync } from 'node:fs';
import { t, esc, icon, ctaBand, pageHead } from '../site.mjs';

export const data = JSON.parse(readFileSync(new URL('../channels.json', import.meta.url), 'utf8'));

export const meta = c => ({
  title: t(c.lang, 'القنوات | لبيلي', 'Channels | Labbily'),
  description: t(c.lang, 'حالة كل قناة مراسلة في لبيلي كما هي فعلًا: ما هو جاهز في المنصة، وما ينتظر موافقة، وما لم تُعلن إتاحته بعد.', 'The actual status of each messaging channel in Labbily: what is built, what awaits approval, and what has not been announced.'),
});

const STATUS = {
  ready: ['مدعومة في المنصة', 'Built into the platform'],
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
  const row = ch => `<tr class="channel" role="row" data-channel="${esc(ch.id)}">
        <th scope="row" role="rowheader" class="channel__name" lang="${lang(ch.name[c.lang])}">${esc(ch.name[c.lang])}</th>
        <td role="cell" data-label="${esc(head[1])}"><p class="channel__text">${esc(ch.text[c.lang])}</p>${ch.limit ? `<p class="channel__limit">${esc(ch.limit[c.lang])}</p>` : ''}</td>
        <td role="cell" data-label="${esc(head[2])}"><span class="status status--${esc(ch.code)}">${esc(L(...STATUS[ch.code]))}</span></td>
        <td role="cell" data-label="${esc(head[3])}">${ch.commercial === 'available' ? L('متاحة', 'Available') : L('لم تُعلن بعد', 'Not announced yet')}</td>
      </tr>`;
  const group = (list, title) => (list.length ? `<tbody role="rowgroup"><tr class="channels__group" role="row"><th colspan="4" scope="colgroup" role="columnheader">${title}</th></tr>${list.map(row).join('')}</tbody>` : '');
  const ready = channels.filter(ch => ch.code === 'ready');
  const other = channels.filter(ch => ch.code !== 'ready');
  return `${notice}
  <table class="channels" role="table">
    <caption class="visually-hidden">${L('حالة كل قناة في لبيلي', 'Status of each channel in Labbily')}</caption>
    <thead role="rowgroup"><tr role="row">${head.map(h => `<th scope="col" role="columnheader">${h}</th>`).join('')}</tr></thead>
    ${group(ready, L('جاهزة في المنصة', 'Built into the platform'))}
    ${group(other, L('غير متاحة للمراسلة الآن', 'Not available for messaging now'))}
  </table>`;
}

export function body(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  const day = `<time datetime="${esc(data.reviewed)}" dir="ltr">${esc(data.reviewed)}</time>`;
  return `${pageHead(c, {
    title: L('القنوات كما هي فعلًا', 'Channels, as they actually are'),
    lede: L('تصل رسائل القنوات المربوطة إلى صندوق وارد واحد. نعرض هنا حالة كل قناة دون مبالغة.', 'Messages from connected channels arrive in one inbox. Here is the status of each channel, without overstatement.'),
  })}
<section class="section section--flush-top" aria-label="${L('حالة القنوات', 'Channel status')}">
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
