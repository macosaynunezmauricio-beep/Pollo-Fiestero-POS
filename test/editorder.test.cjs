const test=require('node:test');
const assert=require('node:assert/strict');
const Model=require('../app/src/main/assets/model.js');
const now=new Date('2026-12-12T18:00:00Z');
const day=Model.businessDay(now);
const make=(method=null)=>{
 const line={...Model.editProduct('entero'),qty:1};
 return Model.initial({id:27,orderId:'same',day,time:now.toISOString(),items:[line],total:20500,
  method,...(method==='Efectivo'?{received:50000,change:29500}:{}),
  delivery:{type:'delivery',fee:2000,address:'Prueba'},expectedCash:50000},now);
};
const fixed={index:0,qty:1}, side={id:'refresco',qty:2};
const edit=(s,lines,patch={})=>Model.transition(s,{kind:'edit',lines,reason:'Cambio solicitado',...patch},now);
test('aumenta, agrega y quita en el mismo folio; el método previsto no cobra',()=>{
 const old=Model.transition(make(),{kind:'ready'},now);
 const next=edit(old,[{...fixed,qty:2},side],{method:'Transferencia'});
 assert.equal(next.total,44000);assert.equal(next.id,old.id);assert.equal(next.orderId,old.orderId);
 assert.equal(next.day,old.day);assert.equal(next.stage,'active');assert.equal(next.paidDay,null);
 assert.equal(next.preferredMethod,'Transferencia');assert.equal(Model.reportable(next),false);
 assert.equal(next.expectedCash,undefined);assert.equal(next.delivery.address,'Prueba');
 assert.equal(next.audit.at(-1).before.total,20500);assert.equal(next.audit.at(-1).after.total,44000);
 assert.equal(edit(next,[{index:0,qty:0},{index:1,qty:1}],{method:'Transferencia'}).total,4500);
 const paid=Model.transition(next,{kind:'pay',method:'Transferencia'},now);
 assert.equal(paid.preferredMethod,undefined);assert.equal(paid.method,'Transferencia');
});
test('granel respeta precios del catálogo; evita pedidos vacíos, cantidades inválidas y líneas duplicadas',()=>{
 const s=make();
 const x=edit(s,[fixed,{id:'granel-15000',qty:1},{id:'granelt-2000',qty:1}]);
 assert.equal(x.total,37500);assert.equal(x.items[1].grams,366);assert.equal(x.items[2].grams,500);
 for(const lines of [[],[{...fixed,qty:-1}], [{...fixed,qty:1.5}], [fixed,fixed], [fixed,{id:'granel-1',qty:1}]])
  assert.throws(()=>edit(s,lines));
 assert.equal(edit(s,[fixed,{...side,qty:1}],{method:'Efectivo'}).expectedCash,50000);
 assert.equal(edit(s,[{...fixed,qty:3}],{method:'Efectivo'}).expectedCash,undefined);
});
test('un folio cobrado exige confirmación de la corrección y nunca cambia fecha ni vuelve a cobrar',()=>{
 const s=make('Efectivo');
 assert.throws(()=>edit(s,[fixed],{method:'Tarjeta'}),/Confirma/);
 let r=edit(s,[fixed],{method:'Tarjeta',settled:true});
 assert.equal(r.received,undefined);assert.equal(r.change,undefined);
 assert.equal(r.paidDay,s.paidDay);assert.equal(r.paidAt,s.paidAt);assert.equal(r.audit.at(-1).kind,'edit');
 assert.throws(()=>edit(r,[fixed,side],{method:'Efectivo',settled:true,received:25000}),/efectivo recibido/);
 r=edit(r,[fixed,side],{method:'Efectivo',settled:true,received:50000});
 assert.equal(r.total,25500);assert.equal(r.change,24500);assert.equal(r.paidDay,s.paidDay);
 assert.throws(()=>edit({...s,paidDay:'2026-12-11'},[fixed],{method:'Tarjeta',settled:true}),/otro día/);
 assert.throws(()=>edit({...s,stage:'void'},[fixed],{method:'Tarjeta',settled:true}),/anulado/);
});
