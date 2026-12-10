const {test}=require('node:test');
const {strict:assert}=require('node:assert');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const root='app/src/main/assets/';
const sandbox={};
vm.createContext(sandbox);
vm.runInContext(readFileSync(root+'model.js','utf8')+readFileSync(root+'pilot.js','utf8')+';this.P=Pilot;',sandbox);
const sale={id:43,orderId:'12345678-abc',stage:'active',delivery:{type:'delivery',address:'private',reference:'private'},method:null,total:20500,time:'2026-12-09T20:00:00Z',audit:[{}],customerId:12};
const payload=s=>JSON.parse(JSON.stringify(sandbox.P.project(s)));
test('solo sale el contrato ficticio y el importe',()=>{
  const p=payload(sale);
  assert.equal(p.id,'caja-piloto-12345678-abc');assert.equal(p.folio,'0043');
  assert.equal(p.estado,'preparando');assert.equal(p.cobrarCentavos,20500);
  assert.equal(p.revision,1);assert.equal(p.creadoMs,1796846400000);
  assert.deepEqual(Object.keys(p).sort(),['cobrarCentavos','creadoMs','estado','folio','id','revision']);
  assert.equal(payload({...sale,delivery:{type:'pickup'}}),null);
});
test('estados posteriores usan el mismo id y no cobran pedidos pagados',()=>{
  const p=payload({...sale,stage:'ready',method:'Efectivo',audit:[{},{}]});
  assert.equal(p.id,payload(sale).id);assert.equal(p.estado,'listo');
  assert.equal(p.cobrarCentavos,0);assert.equal(p.revision,2);
  assert.equal(payload({...sale,stage:'delivered'}).estado,'entregado');
  assert.equal(payload({...sale,stage:'void'}).estado,'anulado');
});
