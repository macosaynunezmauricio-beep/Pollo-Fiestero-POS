const test=require('node:test');
const assert=require('node:assert/strict');
const {products,bulk,total,summarize,businessDay}=require('../app/src/main/assets/model.js');
test('granel por importe, límites, porciones exactas y fracciones',()=>{
  for(const [cents,grams] of [[10000,208],[11999,250],[12000,250],[12001,293],[15000,366],[20500,500],[20501,549],[28000,750],[28001,757],[36000,973]]){
    assert.equal(bulk(cents).grams,grams);
    assert.equal(bulk(cents).price,cents);
  }
  for(const cents of [9999,36001,10000.5,NaN])assert.equal(bulk(cents),null);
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
