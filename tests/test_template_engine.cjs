// P10.8: the client template engine must agree with the server and with Meta's documented contract
// (docs/blueprint/v1.0/P10/META-CONTRACT.md). The engine is a classic script, so it runs in a context with the
// three shell helpers it uses.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ctx=vm.createContext({sv:(ar,en)=>en,esc,icon:n=>'<svg data-icon="'+n+'"></svg>',zoneWall:()=>'2026-12-08T10:30',me:{name:'Huda'}});
vm.runInContext(fs.readFileSync(require.resolve('../labbily/static/template-engine.js'),'utf8')+
 ';globalThis.engine={normalizeTemplate,validateTemplate,templatePayload,templatePreview,prefillValues,variableLabel}',ctx);
const {normalizeTemplate,validateTemplate,templatePayload,templatePreview,prefillValues}=ctx.engine;
// Values made in the engine's context have that context's prototypes; compare plain copies.
const plain=x=>JSON.parse(JSON.stringify(x));
const codes=(model,values)=>plain(validateTemplate(model,values).map(e=>e.code));
const template=(body,extra=[])=>normalizeTemplate({name:'t',language:'ar',components:[{type:'BODY',text:body},...extra]});

test('named variables are listed once, sent by name and filled from the conversation',()=>{
 const m=template('Hi {{customer_name}}, order {{order_id}} for {{customer_name}}');
 assert.deepEqual(plain(m.variables.map(v=>v.key)),['body.customer_name','body.order_id']);
 const values={...prefillValues(m,{identity:{name:'Sara'}}),'body.order_id':'A-7'};
 assert.equal(values['body.customer_name'],'Sara');
 assert.deepEqual(codes(m,values),[]);
 assert.deepEqual(plain(templatePayload(m,values).parameters),{customer_name:'Sara',order_id:'A-7'});
});

test('positional variables stay a list in order',()=>{
 const m=template('Order {{2}} for {{1}}');
 assert.deepEqual(plain(templatePayload(m,{'body.1':'Sara','body.2':'A-7'}).parameters),['Sara','A-7']);
});

test('what Meta would reject is reported before sending',()=>{
 assert.ok(codes(template('Hi {{1}} and {{name}}')).includes('variables_mixed'));
 assert.ok(codes(template('Hi {{1}} and {{3}}')).includes('variables_not_sequential'));
 assert.ok(codes(template('Hi {{First Name}}')).includes('variable_format'));
 assert.ok(codes(template('Hi {{name}}',[{type:'HEADER',format:'TEXT',text:'For {{1}}'}])).includes('variables_mixed'));
 const qr={type:'QUICK_REPLY',text:'Yes'},url={type:'URL',text:'Go',url:'https://a.example'};
 assert.ok(codes(template('Hi',[{type:'BUTTONS',buttons:[qr,url,{...qr,text:'No'}]}])).includes('quick_replies_grouped'));
 assert.ok(!codes(template('Hi',[{type:'BUTTONS',buttons:[url,qr,{...qr,text:'No'}]}])).includes('quick_replies_grouped'));
});

test('a body may start or end with a variable (no such rule in the Meta documentation)',()=>{
 assert.deepEqual(codes(template('{{1}} is ready'),{'body.1':'Your order'}),[]);
});

test('interactive limits: list body 4096, button body 1024, every section named',()=>{
 const list=(body,sections)=>normalizeTemplate({type:'list',body,button:'Options',sections},'interactive');
 assert.deepEqual(codes(list('x'.repeat(4096),[{title:'Branches',rows:[{title:'Olaya'}]}])),[]);
 assert.ok(codes(list('x'.repeat(4097),[{title:'Branches',rows:[{title:'Olaya'}]}])).includes('body_too_long'));
 assert.ok(codes(list('x',[{rows:[{title:'Olaya'}]}])).includes('section_title'));
 const buttons=normalizeTemplate({type:'button',body:'x'.repeat(1025),buttons:[{title:'Yes'}]},'interactive');
 assert.ok(codes(buttons).includes('body_too_long'));
});

test('the preview escapes every value and keeps missing variables visible',()=>{
 const m=template('Hi {{customer_name}} <b>{{order_id}}</b>');
 const html=templatePreview(m,{'body.customer_name':'<img src=x onerror=alert(1)>'});
 assert.ok(!html.includes('<img'));
 assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
 assert.ok(html.includes('&lt;b&gt;'));
 assert.match(html,/data-missing>\{\{order_id\}\}/);
});
