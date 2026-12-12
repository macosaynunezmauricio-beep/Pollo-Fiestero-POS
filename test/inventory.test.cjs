const test=require('node:test');
const assert=require('node:assert/strict');
const I=require('../app/src/main/assets/inventory.js');
const Cash=require('../app/src/main/assets/cut.js');
const Model=require('../app/src/main/assets/model.js');
const day='2026-12-12', now=new Date(day+'T15:00:00Z');
const nextDay='2026-12-13', later=new Date(nextDay+'T15:00:00Z');
const line=(id,qty=1)=>({...Model.products.find(p=>p.id===id),qty});
const record=(store,kind,entries,reason='',date=day,clock=now)=>I.save(store,{day:date,kind,values:Object.entries(entries).map(([id,amount])=>({id,amount})),reason},clock);

test('inputs preserve quarters, grams and explicit zero; reject invalid precision',()=>{
  for(const [id,raw,value] of [['chicken','3.25',13],['poc','1,375',1375],['granelt','0.125',125],['refresco','0',0],['refresco','',null],['chicken','1.1',null],['poc','-1',null],['refresco','0.5',null],['poc','1.0001',null]])
    assert.equal(I.parse(id,raw),value);
});

test('replenishments accumulate but never replace opening; corrections, zero and dated movements',()=>{
 let s=record([],'opening',{chicken:40,poc:5000,refresco:0});
 s=record(s,'add',{chicken:8,poc:1500,refresco:4});
 s=record(s,'add',{chicken:4});
 assert.throws(()=>record(s,'opening',{chicken:44}),/motivo/);
 assert.throws(()=>record(s,'other',{chicken:1}),/motivo/);
 assert.throws(()=>record(s,'count',{crema:0}),/primero/);
 s=record(s,'other',{chicken:4},'Merma');
 s=record(s,'count',{chicken:0,refresco:4});
 const row=I.rows(s,[],day)[0];
 assert.deepEqual([row.opening,row.added,row.other,row.counted,row.expected,row.difference],[40,12,4,0,48,-48]);
 const s2=record(s,'opening',{chicken:20},'',nextDay,later);
 assert.equal(I.rows(s2,[],nextDay)[0].added,0);
 assert.equal(I.rows(s2,[],day)[0].opening,40);
 assert.equal(I.stateFor(s2,day).events.filter(e=>e.kind==='add').length,4);
 assert.equal(I.validateStored(s2),true);
});

test('count by order origin, include guarded orders, show pending separately and ignore voids',()=>{
 const orders=[
   {id:10,day,paidDay:nextDay,stage:'delivered',items:[line('dos'),line('medio'),line('pc500'),{...Model.bulk(15000),qty:2},line('refresco'),{...Model.bulkTortillas(1000),qty:2}]},
   {id:11,day,stage:'active',items:[line('cuarto'),line('refresco',2)]},
   {id:12,day,stage:'void',items:[line('entero',99)]},
   {id:13,day:nextDay,stage:'delivered',items:[line('entero',99)]}
 ];
 let s=record([],'opening',{chicken:12,poc:1500,refresco:5,granelt:1000});
 s=record(s,'count',{chicken:2,poc:268,refresco:1,granelt:500});
 const rows=I.rows(s,orders,day);
 const find=id=>rows.find(r=>r.id===id);
 assert.deepEqual(find('chicken'),{id:'chicken',opening:12,added:0,other:0,counted:2,recorded:11,pending:1,folios:[10,11],expected:1,physical:2,difference:0});
 assert.equal(find('poc').recorded,1232);
 assert.equal(find('poc').difference,0);
 assert.equal(find('granelt').expected,500);
 assert.equal(find('refresco').difference,-3);
 assert.equal(I.stats(rows).differences,1);
 const snapshot={day,rows:rows.filter(I.relevant)};
 assert.equal(I.validateSnapshot(snapshot,day),true);
 assert.equal(I.validateSnapshot({...snapshot,rows:snapshot.rows.map(r=>({...r,difference:0}))},day),false);
});

test('daily close saves an independent historical inventory snapshot and legacy closes remain valid',()=>{
 const opening=Cash.appendOpening([],{day,amount:10000},now);
 const fields={day,cashSales:18500,gross:18500,delivery:0,orders:1,opening:10000,openingRevision:1,withdrawals:0,counted:28500,expected:28500,difference:0};
 const s=record([],'opening',{chicken:8});
 const rs=I.rows(s,[{id:9,day,stage:'delivered',items:[line('entero')]}],day).filter(I.relevant);
 const closed=Cash.appendDailyClose(opening,{...fields,inventory:{day,rows:rs}},now);
 assert.equal(Cash.validateDaily(closed),true);
 assert.equal(Cash.latestClose(closed,day).inventory.rows[0].expected,4);
 assert.equal(Cash.validateDaily(Cash.appendDailyClose(opening,fields,now)),true);
 assert.throws(()=>Cash.appendDailyClose(opening,{...fields,inventory:{day:nextDay,rows:rs}},now));
 assert.throws(()=>I.save(s,{day,kind:'add',revision:0,values:[{id:'chicken',amount:4}]},now),/cambiaron/);
});

test('the inventory scripts can be served by the packaged Android WebView',()=>{
 const fs=require('node:fs'), path=require('node:path');
 const assets=path.join(__dirname,'../app/src/main/assets');
 const document=fs.readFileSync(path.join(assets,'index.html'),'utf8');
 const scripts=Array.from(document.matchAll(/<script src="([^"]+)"/g),x=>x[1]);
 assert.ok(scripts.length&&scripts.includes('inventoryui.js'));
 for(const src of scripts){
   assert.match(src,/^[a-z]+\.js$/);
   assert.ok(fs.existsSync(path.join(assets,src)),src);
 }
});

test('un apartado queda en el local hasta la entrega, aunque se pague antes',()=>{
  const data=record(record([],'opening',{chicken:48}),'count',{chicken:48});
  const sale=Model.initial({id:1,items:[line('entero')],method:'Efectivo',total:18500,day,time:now.toISOString()},now);
  const r=I.rows(data,[sale],day)[0];
  assert.deepEqual([r.expected,r.physical,r.pending,r.difference],[44,48,4,0]);
  const delivered=Model.transition(sale,{kind:'pickup-delivered'},now);
  const d=I.rows(data,[delivered],day)[0];
  assert.deepEqual([d.expected,d.physical,d.pending,d.difference],[44,44,0,4]);
  const legacy={...r,difference:4}; delete legacy.physical;
  assert.ok(I.validateSnapshot({day,rows:[legacy]},day));
  assert.ok(!I.validateSnapshot({day,rows:[{...r,physical:44,difference:4}]},day));
});
test('reglas por presentación, porciones extra y correcciones sin afectar el importe',()=>{
  const rules=[{from:'entero',id:'arroz',amount:2},{from:'medio',id:'arroz',amount:1},
    {from:'entero',id:'granelt',amount:250}];
  assert.ok(I.validRules(rules));
  for(const bad of [[...rules,rules[0]],[{from:'arroz',id:'arroz',amount:1}],
      [{from:'medio',id:'poc',amount:1}],[{...rules[0],amount:0}],[{...rules[1],amount:1.5}]]){
    assert.equal(I.validRules(bad),false);
  }
  const items=[line('entero',2),line('arroz')];
  const start=Model.initial({id:1,items,method:null,total:Model.total(items),day,time:now.toISOString()},now);
  const sale={...start,includedRules:I.rulesFor(items,rules)};
  assert.equal(sale.includedRules.length,2);
  const usage=t=>I.rows([], [t],day).find(r=>r.id==='arroz').recorded;
  assert.equal(usage(start),1);
  assert.equal(usage(sale),5);
  assert.equal(sale.total,39000);
  assert.equal(I.usage(items,rules).get('granelt'),500);
  const corrected=Model.transition(sale,{kind:'correct',quantities:[1,1],reason:'Ajuste'},now);
  assert.equal(usage(corrected),3);
  assert.equal(corrected.total,20500);
  assert.equal(usage(Model.transition(corrected,{kind:'void',reason:'Cancelado'},now)),0);
});
