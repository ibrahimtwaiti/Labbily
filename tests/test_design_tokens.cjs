// Design System V2 (P8b): the colour tokens must keep WCAG 2.2 AA contrast in light and dark.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const css=fs.readFileSync(path.join(__dirname,'../labbily/static/workspace-controls.css'),'utf8');

function block(selector){
  const start=css.indexOf(selector+' {');
  assert.ok(start>=0,'token block missing: '+selector);
  const body=css.slice(start,css.indexOf('}',start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(m=>[m[1],m[2]]));
}
const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};

const light=block('body:not(:has(.public-site))');
const dark={...light,...block(':root[data-theme=dark] body:not(:has(.public-site))')};
// [foreground, background, minimum]: text 4.5:1, control boundaries and the rail indicator 3:1.
const pairs=[
  ['text','canvas',4.5],['text','panel',4.5],['text','panel-alt',4.5],
  ['secondary','canvas',4.5],['secondary','panel',4.5],['secondary','panel-alt',4.5],
  ['accent-text','panel',4.5],['accent-text','soft',4.5],
  ['on-disabled','disabled',4.5],['ai-text','ai-surface',4.5],
  ['rail-text','rail',4.5],['rail-text','rail-active',4.5],['rail-active-text','rail-active',4.5],
  // P9-R3: the active marker is --rail-indicator (action blue on the light rail, lime on the dark one).
  ['edge','panel',3],['rail-indicator','rail',3],['rail-indicator','rail-active',3],
];
for (const [name,tokens] of [['light',light],['dark',dark]]) {
  test('V2 '+name+' tokens meet AA contrast',()=>{
    for (const [fg,bg,min] of pairs) {
      assert.ok(tokens[fg]&&tokens[bg],`${name}: token --${fg} or --${bg} not defined`);
      const r=ratio(tokens[fg],tokens[bg]);
      assert.ok(r>=min,`${name}: --${fg} on --${bg} is ${r.toFixed(2)}:1, needs ${min}:1`);
    }
  });
}
// R06 monochrome: the primary action is black with white text in light and white with near-black text in dark.
test('primary action text is readable in both themes',()=>{
  for (const tokens of [light,dark]) assert.ok(ratio(tokens['on-action'],tokens.action)>=4.5,`--on-action on --action is ${ratio(tokens['on-action'],tokens.action).toFixed(2)}:1`);
});
