const test=require('node:test');
const assert=require('node:assert/strict');
const Model=require('../app/src/main/assets/model.js');
const {products,bulk,refreshBulkDraft,total,summarize,businessDay}=Model;
test('granel por importe, límites, porciones exactas y fracciones',()=>{
  for(const [cents,grams,reference] of [[10000,208,48000],[11999,250,48000],[12000,250,48000],[12001,293,41000],[15000,366,41000],[20500,500,41000],[20501,549,112000/3],[25000,670,112000/3],[28000,750,112000/3],[28001,750,112000/3],[30000,804,112000/3],[36000,964,112000/3]]){
    assert.equal(bulk(cents).grams,grams);
    assert.equal(bulk(cents).price,cents);
    assert.ok(Math.abs(bulk(cents).rate-reference)<1e-8);
  }
  for(const cents of [9999,36001,37000,10000.5,NaN])assert.equal(bulk(cents),null);
  assert.equal(products.find(p=>p.id==='pc1000').price,37000);
});
test('recalcula solo el borrador sin modificar su importe, cantidad ni objeto previo',()=>{
  const line={...bulk(36000),grams:973,rate:37000,qty:2};
  const original={id:'pendiente',items:[line]};
  const current=refreshBulkDraft(original);
  assert.equal(current.id,original.id);
  assert.equal(current.items[0].qty,2);
  assert.equal(current.items[0].grams,964);
  assert.equal(original.items[0].grams,973);
  assert.equal(total(current.items),72000);
  assert.equal(refreshBulkDraft(current),current);
});
test('un pollo y medio kilo cuestan $390',()=>{
  assert.equal(total(['entero','pc500'].map(key=>({...products.find(p=>p.id===key),qty:1}))),39000);
});
test('corte acumula pollos, gramos, complementos y métodos de pago',()=>{
  const cart=(id,qty)=>({...products.find(p=>p.id===id),qty});
  const items=[cart('dos',1),cart('medio',1),cart('pc250',2),{...bulk(15000),qty:1},cart('colado',2)];
  const sales=[{items,total:total(items),method:'Tarjeta'},{items:[cart('cuarto',1)],total:7000,method:'Efectivo'}];
  const r=summarize(sales);
  assert.equal(r.total,99000);assert.equal(r.grams,866);assert.equal(r.quarters,11);
  assert.equal(r.sides,2);assert.deepEqual(r.payments,{Tarjeta:92000,Efectivo:7000});
});
test('día de operación de Mérida en el cambio de fecha UTC',()=>{
  assert.equal(businessDay(new Date('2026-11-28T04:30:00Z')),'2026-11-27');
  assert.equal(businessDay(new Date('2026-11-28T06:30:00Z')),'2026-11-28');
});

test('pedido: preparación independiente del pago, corrección y anulación auditadas',()=>{
  const timestamp=new Date('2026-11-27T19:15:00Z');
  const nextDay=new Date('2026-11-28T19:15:00Z');
  const entero={...Model.products.find(p=>p.id==='entero'),qty:2};
  const s=Model.initial({method:null,time:timestamp.toISOString(),day:Model.businessDay(timestamp),
    items:[entero],total:37000},timestamp);
  assert.equal(Model.reportable(s),false);
  assert.throws(()=>Model.transition(s,{kind:'delivered'},timestamp),/cambió/);
  assert.throws(()=>Model.transition(s,{kind:'correct',quantities:[0],reason:'duplicado'},timestamp),/Anular/);
  const ready=Model.transition(s,{kind:'ready'},timestamp);
  const corrected=Model.transition(ready,{kind:'correct',quantities:[1],reason:'  duplicado  '},timestamp);
  assert.equal(Model.stage(corrected),'active');
  assert.equal(corrected.audit.at(-1).before.total,37000);
  assert.equal(corrected.audit.at(-1).after.total,18500);
  assert.equal(corrected.audit.at(-1).after.items[0].qty,1);
  assert.equal(corrected.audit.at(-1).reason,'duplicado');
  assert.equal(ready.items[0].qty,2);
  const pay=Model.transition(corrected,{kind:'pay',method:'Tarjeta'},nextDay);
  assert.equal(Model.stage(pay),'active');
  assert.equal(Model.saleDay(pay),'2026-11-28');
  assert.equal(Model.reportable(pay),true);
  assert.throws(()=>Model.transition(pay,{kind:'pay',method:'Tarjeta'},nextDay),/cambió/);
  assert.throws(()=>Model.transition(pay,{kind:'void',reason:'cancelación'},nextDay),/devuelto/);
  const voided=Model.transition(pay,{kind:'void',reason:'cancelación',refunded:true},nextDay);
  assert.equal(Model.reportable(voided),false);
  assert.equal(voided.audit.at(-1).before.method,'Tarjeta');
  assert.equal(voided.total,18500);
  assert.throws(()=>Model.transition(voided,{kind:'ready'},nextDay),/anulado/);
  const legacy={...voided,stage:undefined,audit:undefined};
  assert.equal(Model.stage(legacy),'legacy');
  assert.equal(Model.reportable(legacy),true);
});
