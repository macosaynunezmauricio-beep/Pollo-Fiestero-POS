const test=require('node:test');
const assert=require('node:assert/strict');
const Model=require('../app/src/main/assets/model.js');
const Inventory=require('../app/src/main/assets/inventory.js');
const Thermal=require('../app/src/main/assets/thermal.js');
const Backup=require('../app/src/main/assets/backup.js');
const now=new Date('2026-12-27T18:00:00Z'),day=Model.businessDay(now);
const product=(id,qty=1)=>({...Model.editProduct(id),qty});
function ticket(items,method='Tarjeta'){
  return Model.initial({id:1,orderId:'prueba-uno',time:now.toISOString(),day,items,total:Model.total(items),method},now);
}
const move=(t,a,ms=0)=>Model.transition(t,a,new Date(+now+ms));
const add={kind:'charge-extra',method:'Efectivo',received:5000,amount:3500,additions:[{id:'platano',qty:1}]};
test('1½, 3¼, varias parejas y reglas de consumo de cada presentación',()=>{
  const half=[product('entero'),product('medio')];
  assert.equal(Model.total(Model.pricedItems(half)),30500);
  const raw=[product('entero',3),product('cuarto')],discount=Model.pricedItems(raw);
  assert.equal(Model.total(discount),60500);
  assert.equal(Inventory.usage(discount).get('chicken'),13);
  assert.deepEqual(Model.pricedItems(discount),discount);
  assert.equal(Model.total(Model.pricedItems(raw,false)),62500);
  const more=Model.pricedItems([product('dos'),product('entero',4)]);
  assert.equal(more.length,1);
  assert.equal(more[0].qty,3);
  const rules=[{from:'entero',id:'arroz',amount:1}];
  assert.equal(Inventory.usage(more,rules).get('arroz'),4);
  assert.equal(Inventory.usage(more,[...rules,{from:'dos',id:'arroz',amount:2}]).get('arroz'),6);
  assert.equal(Inventory.usage(more).get('chicken'),24);
});
test('respeta tarifas vigentes, precios anteriores y la opción más económica',()=>{
  const old=[product('entero',2)];
  try{
    Model.applyCatalog({prices:{entero:16000,medio:11000},extras:[]});
    assert.equal(Model.total(Model.pricedItems(old)),37000);
    assert.equal(Model.total(Model.pricedItems([product('entero',2)])),32000);
    assert.equal(Model.total(Model.pricedItems([product('entero'),product('medio')])),27000);
  }finally{Model.applyCatalog();}
});
test('cocina omite lo listo, entregado, anulado y el domicilio. Mantiene los pendientes de pago',()=>{
  const a=ticket([product('dos',2),product('cuarto')]);
  const b=ticket([product('medio'),product('pc750'),product('pc1000')],null);
  const partial=move(b,{kind:'pickup-prep',part:'chicken',done:true});
  const done=move(partial,{kind:'pickup-prep',part:'poc',done:true});
  const ignore=[{...a,stage:'delivered'},{...a,stage:'void'},{...a,delivery:{type:'delivery'}}];
  assert.deepEqual(Model.production([a,partial,...ignore]),{quarters:17,grams:1750,ready:0,unpaid:1});
  assert.deepEqual(Model.production([a,done,...ignore]),{quarters:17,grams:0,ready:1,unpaid:1});
});
test('deshacer hasta el segundo 15 conserva estado, cobro, fecha e inventario',()=>{
  for(const stage of ['active','ready']){
    const t={...ticket([product('cuarto')],stage==='active'?'Tarjeta':null),stage};
    const delivered=move(t,{kind:stage==='active'?'pickup-delivered':'delivered',reason:'Entrega en mostrador'});
    const action={kind:'pickup-reopen'};
    const back=move(delivered,action,14999);
    assert.equal(back.stage,stage);
    assert.deepEqual(Model.payments(back),Model.payments(t));
    assert.deepEqual(Inventory.usage(back.items),Inventory.usage(t.items));
    assert.throws(()=>move(delivered,action,15000));
    assert.throws(()=>move({...delivered,delivery:{type:'delivery'}},action));
    assert.throws(()=>move(back,action,14999));
  }
});
test('extras respetan el primer cobro, porciones en mano, métodos, recibo y respaldo',async()=>{
  const t=ticket([product('entero'),{...product('platano'),inHand:1}]);
  const one=move(t,add,3000);
  const two=move(one,{...add,method:'Transferencia'},5000);
  assert.equal(two.total,29000);
  assert.equal(two.items[1].inHand,1);
  assert.equal(Inventory.usage(two.items).get('platano'),3);
  assert.equal(two.audit.at(-1).before.total,25500);
  assert.equal(two.paidAt,t.paidAt);
  assert.deepEqual(Model.summarize([two]).payments,{Tarjeta:22000,Efectivo:3500,Transferencia:3500});
  assert.equal(Model.paidBy(two,'Efectivo'),3500);
  const [client]=Thermal.copies(two,Model,n=>'$'+n/100,true);
  assert.match(client,/Inicial Tarjeta \$220/);
  assert.match(client,/Cambio \$15/);
  assert.match(client,/Extra Transferencia \$35/);
  const payload={ventas:[two],clientes:[],orden:null},pass='Prueba de respaldo';
  const backup=await Backup.decrypt(await Backup.encrypt(payload,pass),pass);
  assert.deepEqual(backup.data,payload);
  two.extraPayments[0].amount++;
  await assert.rejects(Backup.encrypt(payload,pass),/válidos/);
});
test('bloquea extras de otro día, no pagados, ajenos, entregados, con monto incorrecto o efectivo insuficiente',()=>{
  const a=ticket([product('entero')]);
  for(const t of [{...a,method:null},{...a,stage:'delivered'},{...a,delivery:{type:'delivery'}}])
    assert.throws(()=>move(t,add));
  for(const change of [{received:3499},{amount:3600},{additions:[{id:'entero',qty:1}],amount:18500,received:18500}])
    assert.throws(()=>move(a,{...add,...change}));
  assert.throws(()=>move(a,add,86400000));
});
