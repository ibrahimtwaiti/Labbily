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
  const groups = [
    ['ready', L('جاهزة في المنصة', 'Built into the platform')],
    ['blocked', L('غير متاحة للمراسلة الآن', 'Not available for messaging now')],
    ['not_messaging', null],
  ];
  const card = ch => `<li class="channel" data-channel="${esc(ch.id)}">
      <h3 class="channel__name" lang="${/[\u0600-\u06FF]/.test(ch.name[c.lang]) ? 'ar' : 'en'}">${esc(ch.name[c.lang])}</h3>
      <p class="channel__text">${esc(ch.text[c.lang])}</p>
      ${ch.limit ? `<p class="channel__limit">${esc(ch.limit[c.lang])}</p>` : ''}
      <dl class="channel__status">
        <div><dt>${L('في المنصة', 'In the platform')}</dt><dd>${esc(L(...STATUS[ch.code]))}</dd></div>
        <div><dt>${L('الإتاحة التجارية', 'Commercial availability')}</dt><dd>${ch.commercial === 'available' ? L('متاحة', 'Available') : L('لم تُعلن بعد', 'Not announced yet')}</dd></div>
      </dl></li>`;
  const ready = channels.filter(ch => ch.code === 'ready');
  const other = channels.filter(ch => ch.code !== 'ready');
  return `${notice}
  ${ready.length ? `<h2 class="group-title" id="ready-title">${groups[0][1]}</h2><ul class="channels" aria-labelledby="ready-title">${ready.map(card).join('')}</ul>` : ''}
  ${other.length ? `<h2 class="group-title" id="other-title">${groups[1][1]}</h2><ul class="channels channels--quiet" aria-labelledby="other-title">${other.map(card).join('')}</ul>` : ''}`;
}

export function body(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  return `${pageHead(c, {
    title: L('القنوات كما هي فعلًا', 'Channels, as they actually are'),
    lede: L('تصل رسائل القنوات المربوطة إلى صندوق وارد واحد. نعرض هنا حالة كل قناة دون مبالغة.', 'Messages from connected channels arrive in one inbox. Here is the status of each channel, without overstatement.'),
  })}
<section class="section section--flush-top" aria-label="${L('حالة القنوات', 'Channel status')}">
  <div class="wrap channels-wrap">
    ${channelList(c, data.channels)}
    <p class="fine">${L(`آخر مراجعة: ${data.reviewed}. أسماء القنوات علامات تجارية لأصحابها، ولا تعني شراكة.`, `Last reviewed: ${data.reviewed}. Channel names are trademarks of their owners and do not imply partnership.`)}</p>
  </div>
</section>
${ctaBand(c, {
  title: L('اعرف ما يمكن تفعيله لفريقك', 'Find out what can be turned on for your team'),
  text: L('اطلب الوصول من تطبيق لبيلي وسنوضح لك القنوات المتاحة لمساحتك.', 'Request access in the Labbily app and we will tell you which channels are available for your workspace.'),
  demoHref: './#demo',
})}`;
}
