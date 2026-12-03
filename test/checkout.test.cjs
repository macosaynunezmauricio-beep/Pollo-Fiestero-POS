const test=require('node:test');
const assert=require('node:assert/strict');
const Model=require('../app/src/main/assets/model.js');
const Receipts=require('../app/src/main/assets/receipts.js');
const time=new Date('2026-12-03T16:30:00Z');
const modelSale=(options={})=>Model.initial({
  id:9,method:'Efectivo',day:'2026-12-03',time:time.toISOString(),kitchenNote:'Sin cebolla',
  total:18500,received:20000,change:1500,customerId:33,
  items:[{...Model.products.find(p=>p.id==='entero'),qty:1}],...options},time);
test('un segundo toque solo entrega un mostrador previamente pagado',()=>{
  const paid=modelSale(), when=new Date('2026-12-03T16:45:00Z');
  const delivered=Model.transition(paid,{kind:'pickup-delivered'},when);
  assert.equal(delivered.stage,'delivered');
  assert.equal(delivered.audit.at(-1).kind,'delivered');
  assert.equal(delivered.paidAt,paid.paidAt);
  assert.equal(delivered.paidDay,paid.paidDay);
  assert.equal(delivered.received,paid.received);
  assert.equal(delivered.total,paid.total);
  assert.equal(delivered.kitchenNote,'Sin cebolla');
  assert.equal(delivered.audit.filter(e=>e.kind==='created-paid'||e.kind==='pay').length,1);
  assert.throws(()=>Model.transition(delivered,{kind:'pickup-delivered'},when));
});
test('el atajo no entrega un domicilio ni un pedido de mostrador sin cobrar',()=>{
  const home=modelSale({delivery:{type:'delivery',fee:2000,address:'Calle 99',reference:'Puerta 12'}});
  const held=modelSale({method:null});
  for(const order of [home,held]){
    assert.equal(Model.canDeliverPickup(order),false);
    assert.throws(()=>Model.transition(order,{kind:'pickup-delivered'},time));
  }
  assert.throws(()=>Model.transition(home,{kind:'delivered'},time));
  assert.equal(Model.transition(Model.transition(home,{kind:'ready'},time),{kind:'delivered'},time).stage,'delivered');
});
test('comanda se deriva del folio, sin cobro, teléfono, domicilio ni datos de la ficha',()=>{
  const t=modelSale({
    items:[{...Model.bulk(15000),qty:2}], customerId:33,phone:'9993334444',
    customerName:'Persona Privada',delivery:{type:'delivery',colonia:'Colonia privada',address:'Calle 99',fee:2000}
  });
  const lines=Receipts.comandaLines(t).map(r=>r[0]).join('\n');
  assert.match(lines,/Comanda · Folio 0009/);
  assert.match(lines,/Hora:.*10:30/);
  assert.match(lines,/2 × Poc-chuc a granel · 366 g por porción/);
  assert.match(lines,/Sin cebolla/);
  for(const privateField of ['Calle 99','Colonia privada','Persona Privada','9993334444','Efectivo','$']){
    assert.ok(!lines.includes(privateField));
  }
  assert.equal(Model.kitchenNote(' '.repeat(5)+'a'.repeat(181)).length,180);
});
