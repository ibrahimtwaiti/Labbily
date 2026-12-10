// Owner feedback F03d: the library's starters are data. Every starter has a unique draft-safe key, a sector, a Meta
// category, Arabic or English, a body that passes the engine's structural checks, and a preview meaning for every
// numbered variable; every bilingual scenario pairs an Arabic and an English variant with the same variables.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ctx=vm.createContext({sv:(ar,en)=>en,esc,icon:n=>'<svg data-icon="'+n+'"></svg>',zoneWall:()=>'2026-12-08T10:30',me:{name:'Huda'}});
const read=f=>fs.readFileSync(require.resolve('../labbily/static/'+f),'utf8');
const library=read('template-library.js');
vm.runInContext(read('template-engine.js')+';'+library.slice(library.indexOf('const industryCatalog'),library.indexOf('// P10.8: one library'))
 +library.slice(library.indexOf('// A starter as a library item'),library.indexOf('// The library\'s actions:'))
 +';globalThis.out={normalizeTemplate,validateTemplate,industryCatalog,starterMeanings,starterScenarios,starterItem}',ctx);
const {validateTemplate,industryCatalog,starterMeanings,starterScenarios,starterItem}=ctx.out;
const items=industryCatalog.flatMap(([industry,label,list])=>[
 ...list.map(([name,title,body,marketing])=>starterItem(industry,label,{name,title,body,category:marketing?'MARKETING':'UTILITY',language:'ar',vars:starterMeanings[name]||[]})),
 ...starterScenarios.filter(x=>x.sector===industry).flatMap(x=>['ar','en'].map(language=>starterItem(industry,label,{...x[language],name:x.name+(language==='en'?'_en':''),category:x.category,language,vars:x.vars})))]);
const numbers=body=>[...new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map(m=>Number(m[1])))].sort((a,b)=>a-b);

test('31 existing starters keep their keys and 13 scenarios add 26 bilingual variants',()=>{
 assert.equal(items.length,57);
 assert.equal(starterScenarios.length,13);
 const keys=items.map(i=>i.key);
 assert.equal(new Set(keys).size,keys.length);
 for (const k of ['starter:course_registration','starter:viewing_confirmation','starter:cart_reminder']) assert.ok(keys.includes(k));
 for (const i of items) assert.match(i.model.name,/^[a-z][a-z0-9_]{0,79}$/);
});

test('every starter is structurally valid, categorised and in Arabic or English',()=>{
 const sectors=new Set(industryCatalog.map(([id])=>id));
 for (const i of items) {
  assert.ok(sectors.has(i.industry),i.key);
  assert.ok(['UTILITY','MARKETING'].includes(i.model.category),i.key);
  assert.ok(['ar','en'].includes(i.model.language),i.key);
  assert.deepEqual(JSON.parse(JSON.stringify(validateTemplate(i.model,{},{structureOnly:true}))),[],i.key);
 }
});

test('every numbered variable has a meaning in the template\'s language; no meaning is unused',()=>{
 for (const i of items) {
  const n=numbers(i.model.body);
  assert.equal(i.meanings.length,n.length,i.key);
  assert.deepEqual(n,n.map((_,k)=>k+1),i.key);
  for (const m of i.meanings) {
   assert.ok(m&&m.trim(),i.key);
   assert.equal(/[؀-ۿ]/.test(m),i.model.language==='ar',i.key+': '+m);
  }
 }
});

test('each scenario pairs Arabic and English with the same variables and buttons',()=>{
 for (const x of starterScenarios) {
  assert.deepEqual(numbers(x.ar.body),numbers(x.en.body),x.name);
  assert.equal((x.ar.buttons||[]).length,(x.en.buttons||[]).length,x.name);
  assert.equal(Boolean(x.ar.footer),Boolean(x.en.footer),x.name);
  assert.ok(/[؀-ۿ]/.test(x.ar.body)&&!/[؀-ۿ]/.test(x.en.body),x.name);
 }
 const covered=new Set(starterScenarios.map(x=>x.sector));
 for (const s of ['health','education','store','property','travel']) assert.ok(covered.has(s),s);
});

test('preview meanings never change what is saved as a draft',()=>{
 const i=items.find(x=>x.key==='starter:appointment_reminder_confirm');
 assert.match(i.raw.body,/\{\{1\}\}.*\{\{5\}\}/);
 assert.deepEqual(JSON.parse(JSON.stringify(i.raw.buttons)),[{type:'QUICK_REPLY',text:'تأكيد الحضور'},{type:'QUICK_REPLY',text:'طلب موعد آخر'}]);
 assert.ok(!JSON.stringify(i.raw).includes('اسم الطبيب'));
});
