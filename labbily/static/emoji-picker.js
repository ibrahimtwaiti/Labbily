// Both chunks load on demand. Index the bilingual catalog once, across conversation changes.
function emojiWords(value) {
  return value.normalize('NFKD').toLowerCase().replace(/[\p{M}ـ]/gu,'').replace(/ة/g,'ه').replace(/ى/g,'ي');
}
const emojiAliases = new Map([
  ['👍','إعجاب لايك ممتاز'],['❤️','حب قلب'],['😂','ضحك ههه'],['🇸🇦','السعودية السعوديه KSA'],
  ['😊','ابتسامة مبتسم'],['🙏','شكرا دعاء'],['👋','مرحبا سلام']
]);
let emojiIndex;
function createEmojiPicker(menu,box,user) {
  const pop = menu.querySelector('.emoji-pop');
  const groups = [
    ['smileys','😀',sv('الوجوه والمشاعر','Smileys & emotion')],
    ['gestures','👋',sv('الأشخاص والجسم','People & body')],
    ['components','🦰',sv('المكونات','Components')],
    ['nature','🌿',sv('الحيوانات والطبيعة','Animals & nature')],
    ['food','🍋',sv('الطعام والشراب','Food & drink')],
    ['travel','🚗',sv('السفر والأماكن','Travel & places')],
    ['activities','⚽',sv('الأنشطة','Activities')],
    ['objects','💡',sv('الأشياء','Objects')],
    ['symbols','🔣',sv('الرموز','Symbols')],
    ['flags','🏁',sv('الأعلام','Flags')]
  ];
  const recent = ['recent','🕘',sv('المستخدمة مؤخرًا','Recently used')];
  const tones = [sv('افتراضي','Default'),sv('فاتح','Light'),sv('فاتح متوسط','Medium light'),
    sv('متوسط','Medium'),sv('داكن متوسط','Medium dark'),sv('داكن','Dark')];
  const hands = ['👋','👋🏻','👋🏼','👋🏽','👋🏾','👋🏿'];
  const storageKey = 'labbily.emoji.'+user.tenant_id+'.'+user.id;
  if (!emojiIndex) {
    emojiIndex = new Map();
    for (const [base,group,en,ar,tags,skins] of emojiData) {
      const item = {base,group,label:sv(ar,en),skins,words:emojiWords([base,en,ar,tags,emojiAliases.get(base)].join(' '))};
      emojiIndex.set(base,item);
      for (const skin of skins) emojiIndex.set(skin,item);
    }
  }
  let group = 0, first = 0, second = 0, history = [];
  const searchLabel = sv('ابحث بالعربية أو الإنجليزية','Search in English or Arabic');
  const toneLabel = sv('لون البشرة','Skin tone');
  pop.innerHTML = `<div class="emoji-tools">
    <input type="search" autocomplete="off" aria-label="${searchLabel}" placeholder="${searchLabel}">
    <button type="button" aria-expanded="false" aria-label="${toneLabel}" title="${toneLabel}">👋</button></div>
    <div class="emoji-tones" hidden></div>
    <div class="emoji-tabs"></div>
    <div role="status" class="emoji-status"></div>
    <div class="emoji-grid"></div>`;
  const search = pop.querySelector('input'), grid = pop.querySelector('.emoji-grid');
  const status = pop.querySelector('[role=status]'), tabs = pop.querySelector('.emoji-tabs');
  const tonePanel = pop.querySelector('.emoji-tones'), toggle = pop.querySelector('[aria-expanded]');
  function button(text,label) {
    const el = document.createElement('button');
    el.type = 'button';
    el.title = label;
    el.setAttribute('aria-label',label);
    el.textContent = text;
    return el;
  }
  function showTones(open) {
    toggle.setAttribute('aria-expanded',String(open));
    tonePanel.hidden = !open;
  }
  function updateTones() {
    toggle.textContent = hands[first];
    for (const el of tonePanel.querySelectorAll('button')) {
      el.setAttribute('aria-pressed',String(Number(el.dataset.tone)===(el.dataset.person==='1'?first:second)));
      el.disabled = el.dataset.person==='2' && !first;
    }
  }
  for (const person of [1,2]) {
    const row = document.createElement('div');
    const label = person===1 ? toneLabel : sv('للشخص الثاني','Second person');
    row.setAttribute('role','group');
    row.setAttribute('aria-label',label);
    const caption = document.createElement('span');
    caption.textContent = label;
    row.append(caption);
    hands.forEach((hand,index)=>{
      const el = button(hand,person===2 && !index ? sv('نفس اللون','Same tone') : tones[index]);
      el.dataset.tone = index;
      el.dataset.person = person;
      el.onclick = ()=>{
        if (person===1) { first=index; second=0; } else second=index;
        updateTones();
        paint();
      };
      row.append(el);
    });
    tonePanel.append(row);
  }
  toggle.onclick = ()=>showTones(tonePanel.hidden);
  [recent,...groups].forEach(([key,symbol,label],i)=>{
    const el = button(symbol,label);
    el.dataset.emojiSet = key;
    el.onclick = ()=>{
      group = i-1;
      search.value = '';
      showTones(false);
      paint();
    };
    tabs.append(el);
  });
  // Common single-letter queries can match most of the catalog. Build only the next screenful.
  let matches = [];
  function appendPage() {
    const results = document.createDocumentFragment();
    const start = grid.childElementCount;
    for (const symbol of matches.slice(start,start+80)) {
      const item = emojiIndex.get(symbol);
      const modifiers = Array.from(symbol).filter(c=>/\p{Emoji_Modifier}/u.test(c)).map(c=>tones[c.codePointAt(0)-0x1f3fa]);
      const el = button(symbol,[item.label,...modifiers].join(' · '));
      el.dataset.emoji = symbol;
      el.tabIndex = start || results.childElementCount ? -1 : 0;
      results.append(el);
    }
    grid.append(results);
  }
  grid.onscroll = ()=>{
    if (grid.childElementCount<matches.length && grid.scrollHeight-grid.scrollTop-grid.clientHeight<180) appendPage();
  };
  function paint() {
    const query = emojiWords(search.value.trim());
    const terms = query.split(/\s+/);
    const exact = emojiIndex.get(search.value.trim());
    matches = [];
    if (exact) matches.push(search.value.trim());
    else if (!query && group===-1) matches = history.slice();
    else for (const [base] of emojiData) {
      const item = emojiIndex.get(base);
      if (query ? !terms.every(term=>item.words.includes(term)) : item.group!==group) continue;
      const slot = item.skins.length===25 ? (first-1)*5+(second||first)-1 : first-1;
      matches.push(item.skins[slot] || base);
    }
    grid.replaceChildren();
    appendPage();
    grid.scrollTop = 0;
    Array.from(tabs.children).forEach((el,i)=>el.setAttribute('aria-pressed',String(!query && i===group+1)));
    const title = query ? sv('نتائج البحث','Search results') : (groups[group] || recent)[2];
    status.textContent = grid.childElementCount ? title+' · '+matches.length :
      query ? sv('لا توجد نتائج','No results') : sv('لا توجد رموز حديثة','No recent emoji');
  }
  search.oninput = paint;
  search.onkeydown = event=>{
    if (event.isComposing) return;
    if (event.key==='Enter' || event.key==='ArrowDown') {
      event.preventDefault();
      grid.firstElementChild?.focus();
    }
  };
  grid.onkeydown = event=>{
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const step = getComputedStyle(grid).direction==='rtl' ? -1 : 1;
    const moves = {ArrowRight:step,ArrowLeft:-step,ArrowDown:columns,ArrowUp:-columns};
    if (!Object.hasOwn(moves,event.key)) return;
    event.preventDefault();
    const index = Array.prototype.indexOf.call(grid.children,event.target)+moves[event.key];
    if (index>=grid.childElementCount && index<matches.length) appendPage();
    const next = grid.children[index];
    if (next) { event.target.tabIndex=-1; next.tabIndex=0; next.focus(); }
  };
  grid.onclick = event=>{
    const symbol = event.target.dataset.emoji;
    if (!symbol) return;
    const start = box.selectionStart, end = box.selectionEnd;
    if (box.maxLength>=0 && box.value.length-end+start+symbol.length>box.maxLength) {
      status.textContent = sv('تجاوزت الحد الأقصى للرسالة','Message length limit exceeded');
      return;
    }
    box.setRangeText(symbol,start,end,'end');
    menu.open = false;
    box.focus();
    box.dispatchEvent(new Event('input',{bubbles:true}));
    history = [symbol,...history.filter(value=>value!==symbol)].slice(0,24);
    try { localStorage.setItem(storageKey,JSON.stringify(history)); } catch {}
  };
  return ()=>{
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(stored)) history = stored.filter(value=>emojiIndex.has(value)).slice(0,24);
    } catch {}
    group = history.length ? -1 : 0;
    search.value = '';
    showTones(false);
    updateTones();
    paint();
    if (matchMedia('(pointer:fine)').matches) search.focus({preventScroll:true});
  };
}
