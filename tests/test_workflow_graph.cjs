const test=require('node:test'),assert=require('node:assert/strict');
globalThis.sv=(ar,en)=>en;
const {graphTools}=require('../labbily/static/workflow-graph.js');
const registry={manual_trigger:{trigger:true,ports:['out']},add_tag:{ports:['out']},switch:{dynamic_ports:true}};
const graph=()=>({nodes:[{id:'t',type:'manual_trigger',config:{},position:{x:0,y:0}},{id:'a',type:'add_tag',config:{},position:{x:300,y:0}},{id:'b',type:'add_tag',config:{},position:{x:600,y:0}}],edges:[{source:'t',port:'out',target:'a'},{source:'a',port:'out',target:'b'}]});

test('typed connections refuse self links, links into triggers, duplicates and cycles',()=>{
 const g=graph();
 assert.equal(graphTools.canConnect(g,registry,'a','out','a'),'self');
 assert.equal(graphTools.canConnect(g,registry,'b','out','t'),'into_trigger');
 assert.equal(graphTools.canConnect(g,registry,'t','out','a'),'duplicate');
 assert.equal(graphTools.canConnect(g,registry,'b','out','a'),'cycle');
 assert.equal(graphTools.canConnect(g,registry,'t','out','b'),'');
});

test('switch ports follow its cases plus default',()=>{
 assert.deepEqual(graphTools.ports(registry.switch,{config:{cases:[{port:'vip'},{port:'new'}]}}),['vip','new','default']);
});

test('paste copies nodes with fresh ids and keeps only internal links',()=>{
 const g=graph(),clip={nodes:g.nodes.slice(1).map(n=>({...n,position:{x:10,y:10}})),edges:[g.edges[1],g.edges[0]]};
 const ids=graphTools.paste(g,clip);
 assert.equal(ids.length,2);assert.ok(ids.every(id=>!['a','b'].includes(id)));
 assert.equal(g.edges.filter(e=>ids.includes(e.source)).length,1);
 assert.ok(g.nodes.find(n=>n.id===ids[0]).position.x===50);
 const spots=g.nodes.map(n=>n.position).filter(Boolean);
 assert.equal(new Set(spots.map(p=>p.x+','+p.y)).size,spots.length);
});

test('auto layout places each node one column after its deepest parent',()=>{
 const g=graphTools.layout(graph(),registry),x=id=>g.nodes.find(n=>n.id===id).position.x;
 assert.ok(x('t')<x('a')&&x('a')<x('b'));
});
