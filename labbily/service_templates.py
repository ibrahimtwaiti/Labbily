"""Validated WhatsApp template components and bounded, origin-safe pagination."""
import re
from urllib.parse import quote
from fastapi import HTTPException
from .db import one

def pages(account,edge):
    from .service import provider_request
    found=[];cursor='';seen=set()
    for _ in range(50):
        r=provider_request(account,'GET','/'+edge+'?limit=100'+('&after='+quote(cursor,safe='') if cursor else ''))
        if r.status_code!=200:raise HTTPException(502,'provider_pagination_failed')
        page=r.json()
        if not isinstance(page.get('data'),list):raise HTTPException(502,'invalid_provider_page')
        found.extend(page['data']);paging=page.get('paging',{})
        if not paging.get('next'):return found
        cursor=paging.get('cursors',{}).get('after','')
        if not isinstance(cursor,str) or not cursor or len(cursor)>4000 or cursor in seen:raise HTTPException(502,'invalid_provider_cursor')
        seen.add(cursor)
    raise HTTPException(409,'provider_pagination_limit_retry_with_smaller_catalog')

NAMED=re.compile(r'\{\{([a-z_]+)\}\}');POSITIONAL=re.compile(r'\{\{(\d+)\}\}')

def parameter_format(text):
    """'named' ({{first_name}}), 'positional' ({{1}}) or '' — Meta's two formats; one template never mixes them."""
    named,numbers=NAMED.findall(text),POSITIONAL.findall(text)
    if (named and numbers) or re.search(r'\{\{(?![a-z_]+\}\}|\d+\}\})',text) or text.count('{{')!=len(named)+len(numbers):
        raise HTTPException(422,'template_parameters_mismatch')
    return 'named' if named else 'positional' if numbers else ''

def _value(v):
    if not isinstance(v,str) or not 1<=len(v)<=1000:raise HTTPException(422,'invalid_template_parameters')
    return v

def text_parameters(text,values):
    """Send parameters for one text component (Cloud API): positional values in order, or named values by name."""
    form=parameter_format(text)
    if form=='named':
        names=list(dict.fromkeys(NAMED.findall(text)))
        if not isinstance(values,dict) or set(values)!=set(names):raise HTTPException(422,'template_parameters_mismatch')
        return [{'type':'text','parameter_name':n,'text':_value(values[n])} for n in names]
    if values in (None,{}):values=[]
    if not isinstance(values,list):raise HTTPException(422,'invalid_template_parameters')
    values=[_value(v) for v in values]
    expected=sorted(set(int(n) for n in POSITIONAL.findall(text)))
    if expected!=list(range(1,len(values)+1)):raise HTTPException(422,'template_parameters_mismatch')
    return [{'type':'text','text':v} for v in values]

def components(db,template,payload,ticket,resolve_media=False):
    result=[];header=payload.get('header_parameters',[]);buttons=payload.get('button_parameters',{})
    if not isinstance(buttons,dict):raise HTTPException(422,'invalid_button_parameters')
    used=set();header_used=False
    for c in template:
        kind=c.get('type')
        if kind=='FOOTER':continue
        if kind=='BODY':
            ps=text_parameters(c.get('text',''),payload.get('parameters',[]))
            if ps:result.append({'type':'body','parameters':ps})
        elif kind=='HEADER':
            header_used=True;fmt=c.get('format','TEXT')
            if fmt=='TEXT':ps=text_parameters(c.get('text',''),header)
            elif fmt in {'IMAGE','DOCUMENT'}:
                m=one(db,"SELECT * FROM service_media WHERE id=? AND tenant_id=? AND ticket_id=? AND scan_state IN ('attached','clean')",(payload.get('header_attachment_id'),ticket['tenant_id'],ticket['id']))
                if not m or (fmt=='IMAGE')!=m['mime_type'].startswith('image/'):raise HTTPException(422,'template_header_clean_attachment_required')
                from .service_media import media_url
                ps=[{'type':fmt.lower(),fmt.lower():{'link':media_url(m) if resolve_media else 'validated-at-dispatch'}}]
                if header:raise HTTPException(422,'unexpected_header_parameters')
            else:raise HTTPException(422,'unsupported_template_header_format')
            if ps:result.append({'type':'header','parameters':ps})
        elif kind=='BUTTONS':
            for i,b in enumerate(c.get('buttons',[])):
                key=str(i);value=buttons.get(key);typ=b.get('type')
                if typ=='URL' and '{{' in b.get('url',''):
                    ps=text_parameters(b['url'],[value] if value is not None else [])
                    result.append({'type':'button','sub_type':'url','index':key,'parameters':ps});used.add(key)
                elif typ=='QUICK_REPLY' and value is not None:
                    if not isinstance(value,str) or not 1<=len(value)<=128:raise HTTPException(422,'invalid_quick_reply_payload')
                    result.append({'type':'button','sub_type':'quick_reply','index':key,'parameters':[{'type':'payload','payload':value}]});used.add(key)
                elif typ not in {'URL','PHONE_NUMBER','QUICK_REPLY'}:raise HTTPException(422,'unsupported_template_button_type')
        else:raise HTTPException(422,'unsupported_template_component')
    if set(buttons)!=used or (header and not header_used):raise HTTPException(422,'unexpected_template_parameters')
    return result

# P10.8: interactive session messages (reply buttons or a list). No approval, no variables, only inside the customer
# service window; the server builds the Meta payload and the reply ids, the browser only supplies visible text.
INTERACTIVE={'body':1024,'list_body':4096,'header':60,'footer':60,'reply_buttons':3,'reply_title':20,'list_button':20,'sections':10,'rows':10,
             'row_title':24,'row_description':72,'section_title':24}

def _plain(value,limit,required=False,code='invalid_interactive_message'):
    if value is None or value=='':
        if required:raise HTTPException(422,code)
        return ''
    if not isinstance(value,str) or len(value)>limit or '{{' in value or '}}' in value:raise HTTPException(422,code)
    value=value.strip()
    if required and not value:raise HTTPException(422,code)
    return value

def interactive_message(data):
    """Validate a browser-built interactive message; return the stored shape (ids assigned here)."""
    if not isinstance(data,dict):raise HTTPException(422,'invalid_interactive_message')
    L=INTERACTIVE;kind=data.get('type')
    out={'type':kind,'header':_plain(data.get('header'),L['header']),'body':_plain(data.get('body'),L['list_body' if kind=='list' else 'body'],True),'footer':_plain(data.get('footer'),L['footer'])}
    if kind=='button':
        buttons=data.get('buttons')
        if not isinstance(buttons,list) or not 1<=len(buttons)<=L['reply_buttons']:raise HTTPException(422,'interactive_reply_buttons_1_to_3')
        titles=[_plain(b.get('title') if isinstance(b,dict) else None,L['reply_title'],True,'interactive_button_title_invalid') for b in buttons]
        if len(set(titles))!=len(titles):raise HTTPException(422,'interactive_button_titles_unique')
        out['buttons']=[{'id':f'b{i+1}','title':t} for i,t in enumerate(titles)]
    elif kind=='list':
        out['button']=_plain(data.get('button'),L['list_button'],True,'interactive_list_button_invalid')
        sections=data.get('sections')
        if not isinstance(sections,list) or not 1<=len(sections)<=L['sections']:raise HTTPException(422,'interactive_list_sections_invalid')
        clean=[];n=0;titles=set()
        for s in sections:
            if not isinstance(s,dict) or not isinstance(s.get('rows'),list) or not s['rows']:raise HTTPException(422,'interactive_list_sections_invalid')
            title=_plain(s.get('title'),L['section_title'],True,'interactive_section_title_invalid');rows=[]
            for r in s['rows']:
                if not isinstance(r,dict):raise HTTPException(422,'interactive_list_row_invalid')
                n+=1;t=_plain(r.get('title'),L['row_title'],True,'interactive_list_row_invalid')
                if t in titles:raise HTTPException(422,'interactive_list_rows_unique')
                titles.add(t);rows.append({'id':f'r{n}','title':t,**({'description':d} if (d:=_plain(r.get('description'),L['row_description'],False,'interactive_list_row_invalid')) else {})})
            clean.append({'title':title,'rows':rows})
        if n>L['rows']:raise HTTPException(422,'interactive_list_rows_1_to_10')
        out['sections']=clean
    else:raise HTTPException(422,'invalid_interactive_message')
    return out

def interactive_body(m):
    """The Cloud API `interactive` object for a stored, validated message."""
    body={'type':m['type'],'body':{'text':m['body']}}
    if m.get('header'):body['header']={'type':'text','text':m['header']}
    if m.get('footer'):body['footer']={'text':m['footer']}
    if m['type']=='button':body['action']={'buttons':[{'type':'reply','reply':b} for b in m['buttons']]}
    else:body['action']={'button':m['button'],'sections':m['sections']}
    return body

# Draft header, footer and buttons, stored as Meta components beside the body (P10.8).
def draft_components(header,footer,buttons):
    parts=[]
    if header:
        if not isinstance(header,str) or len(header)>60:raise HTTPException(422,'template_header_invalid')
        try:form=parameter_format(header)
        except HTTPException:raise HTTPException(422,'template_header_invalid') from None
        if header.count('{{')>1 or (form=='positional' and '{{1}}' not in header):raise HTTPException(422,'template_header_invalid')
        parts.append({'type':'HEADER','format':'TEXT','text':header})
    if footer:
        if not isinstance(footer,str) or len(footer)>60 or '{{' in footer:raise HTTPException(422,'template_footer_invalid')
        parts.append({'type':'FOOTER','text':footer})
    if buttons:
        if not isinstance(buttons,list) or len(buttons)>10:raise HTTPException(422,'template_buttons_invalid')
        clean=[]
        for b in buttons:
            if not isinstance(b,dict) or not isinstance(b.get('text'),str) or not 1<=len(b['text'].strip())<=25:raise HTTPException(422,'template_button_text_invalid')
            t=b.get('type');item={'type':t,'text':b['text'].strip()}
            if t=='URL':
                if not isinstance(b.get('url'),str) or len(b['url'])>2000 or not re.fullmatch(r'https://[^\s{}]+(\{\{1\}\})?',b['url']):raise HTTPException(422,'template_button_url_invalid')
                item['url']=b['url']
            elif t=='PHONE_NUMBER':
                if not isinstance(b.get('phone'),str) or not re.fullmatch(r'\+[1-9]\d{6,18}',b['phone']):raise HTTPException(422,'template_button_phone_invalid')
                item['phone_number']=b['phone']
            elif t!='QUICK_REPLY':raise HTTPException(422,'unsupported_template_button_type')
            clean.append(item)
        if sum(b['type']=='URL' for b in clean)>2 or sum(b['type']=='PHONE_NUMBER' for b in clean)>1:raise HTTPException(422,'template_buttons_invalid')
        # Quick replies form one group, before or after the other buttons (QR,QR,URL is valid; QR,URL,QR is not).
        groups=[k for i,k in enumerate(b['type']=='QUICK_REPLY' for b in clean) if i==0 or k!=(clean[i-1]['type']=='QUICK_REPLY')]
        if len(groups)>2:raise HTTPException(422,'template_quick_replies_must_be_grouped')
        parts.append({'type':'BUTTONS','buttons':clean})
    return parts
