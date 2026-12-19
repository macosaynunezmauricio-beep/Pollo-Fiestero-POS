const test=require('node:test');
const assert=require('node:assert/strict');
const Model=require('../app/src/main/assets/model.js');
const Inventory=require('../app/src/main/assets/inventory.js');
const Receipts=require('../app/src/main/assets/receipts.js');
const Backup=require('../app/src/main/assets/backup.js');
const now=new Date('2026-12-19T19:00:00Z'),day=Model.businessDay(now);
function ticket(ids=['entero','pc250'],extra={}){
  const items=ids.map(id=>({...Model.editProduct(id),qty:1}));
  return Model.initial({id:46,orderId:'mixto-46',day,time:now.toISOString(),method:null,
    total:Model.total(items),items,...extra},now);
}
const prep=(t,part,done=true)=>Model.transition(t,{kind:'pickup-prep',part,done},now);
const add=(t,id,qty=1,held=qty)=>Model.transition(t,{kind:'pickup-extras',changes:[{id,qty,held}]},now);
const pay=t=>Model.transition(t,{kind:'pay',method:'Efectivo',received:t.total},now);
const give=t=>Model.transition(t,{kind:'pickup-delivered',reason:'Entrega en mostrador'},now);

test('ambos órdenes de salida, granel y cobro durante la espera sin saltar una entrega parcial',()=>{
  for(const [first,other] of [['chicken','poc'],['poc','chicken']]){
    const initial=ticket(['medio','granel-15000']);
    const partial=prep(initial,first);
    assert.equal(initial.readyPart,undefined);
    assert.equal(partial.stage,'active');
    assert.equal(partial.readyPart,first);
    assert.throws(()=>prep(partial,first));
    assert.throws(()=>prep(partial,'all'));
    assert.throws(()=>Model.transition(partial,{kind:'ready'},now));
    assert.throws(()=>give(pay(partial)));
    const ready=prep(partial,other);
    assert.throws(()=>give(ready));
    assert.equal(ready.stage,'ready');
    const paid=pay(ready);
    const corrected=prep(paid,first,false);
    assert.equal(corrected.stage,'active');
    assert.equal(corrected.readyPart,other);
    assert.throws(()=>give(corrected));
    const delivered=give(prep(corrected,first));
    assert.equal(delivered.total,27000);
    assert.equal(delivered.method,'Efectivo');
    assert.equal(delivered.audit.filter(e=>e.kind==='pay').length,1);
    assert.equal(delivered.stage,'delivered');
    assert.throws(()=>give(delivered));
    assert.throws(()=>prep(delivered,first,false));
  }
});
test('corregir una entrega conserva el pago y la bitácora sin falsear la hora de entrega',()=>{
  const paid=pay(prep(ticket(['entero']),'all'));
  const delivered=give(paid);
  const undo={kind:'pickup-reopen'};
  const ready=Model.transition(delivered,undo,now);
  assert.equal(ready.paidAt,paid.paidAt);
  assert.equal(ready.audit.length,paid.audit.length+2);
  assert.equal(Model.orderDates(ready).delivered,null);
  assert.equal(Model.orderDates(give(ready)).delivered,day);
  assert.throws(()=>Model.transition(ready,undo,now));
  assert.throws(()=>Model.transition(delivered,undo,new Date(+now+31000)));
  assert.throws(()=>Model.transition(Model.transition(paid,{kind:'delivered'},now),undo,now));
});
test('marcar un extra ya registrado no lo cobra dos veces, respeta las existencias y la comanda',()=>{
  const row=add(prep(ticket(),'poc'),'papas',2,1);
  assert.equal(row.readyPart,'poc');
  assert.equal(row.total,35500);
  const data=Inventory.save([],{day,kind:'opening',values:[{id:'papas',amount:5}]},now);
  const stock=t=>Inventory.rows(data,[t],day).find(r=>r.id==='papas');
  const r=stock(row);
  assert.deepEqual([r.recorded,r.expected,r.pending,r.physical],[2,3,1,4]);
  const paid=pay(row);
  const both=add(paid,'papas',2,2);
  assert.equal(both.total,paid.total);
  assert.equal(stock(both).physical,3);
  assert.equal(Model.summarize([both]).sides,2);
  assert.match(Receipts.comandaLines(both).map(r=>r[0]).join(' '),/2 en mano/);
  assert.throws(()=>add(both,'papas',3,3));
  assert.throws(()=>add(both,'spaghetti'));
  assert.throws(()=>add(row,'medio'));
  assert.throws(()=>add(row,'papas',1,2));
  assert.throws(()=>add(row,'papas',0.5,0));
  assert.equal(add(row,'papas',0,0).total,30500);
  assert.throws(()=>add(ticket(['papas']),'papas',0,0));
  assert.equal(add(prep(row,'chicken'),'refresco').stage,'ready');
});
test('sustituir una presentación corrige la preparación y conserva únicamente las marcas vigentes',()=>{
  const s=add(prep(ticket(),'chicken'),'papas',2);
  const edited=Model.transition(s,{kind:'edit',reason:'Cambio de pollo',lines:[
    {id:'medio',qty:1},{index:1,qty:1},{index:2,qty:1}
  ]},now);
  assert.equal(edited.readyPart,undefined);
  assert.equal(edited.items[2].inHand,1);
  assert.equal(edited.total,26500);
  assert.equal(edited.id,s.id);
  assert.equal(edited.orderId,s.orderId);
});
test('el tablero excluye a reparto, anulaciones y folios sin seguimiento',()=>{
  const delivery=ticket(undefined,{delivery:{type:'delivery',fee:2000}});
  const cancelled=Model.transition(ticket(),{kind:'void',reason:'Cambio'},now);
  for(const t of [delivery,cancelled,{...ticket(),stage:'legacy'}]){
    assert.equal(Model.openPickup(t),false);
    assert.throws(()=>prep(t,'chicken'));
    assert.throws(()=>add(t,'papas'));
  }
});
test('el respaldo conserva el avance y rechaza marcas imposibles',async()=>{
  const saved=add(prep(ticket(),'chicken'),'refresco');
  const payload={ventas:[saved],clientes:[],orden:null};
  const key='Ensayo de mostrador';
  const copy=await Backup.decrypt(await Backup.encrypt(payload,key),key);
  assert.deepEqual(copy.data,payload);
  saved.items[2].inHand=2;
  await assert.rejects(Backup.encrypt(payload,key),/válidos/);
});
