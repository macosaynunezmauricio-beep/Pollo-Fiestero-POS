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

function simulatePilot({state='listo', connected=true, outbox=[]}={}){
  const windowEvents={}, buttonEvents={}, sends=[], acks=[];
  const button={addEventListener:(key, fn)=>{buttonEvents[key]=fn;}};
  const nav={append(el){assert.equal(el,button);}};
  const small={};
  let linkTaps=0, rechecks=0;
  const ctx={
    document:{createElement:()=>button,querySelector:s=>s==='#moreDelivery'?nav:s==='#navMore'?null:small},
    // Native internet state takes precedence over WebView's navigator.onLine.
    navigator:{onLine:true},
    window:{
      RepartoPiloto:{
        estado:()=>state,tieneInternet:()=>connected,vincular:()=>{linkTaps++;},
        revalidarSiPendiente:()=>{rechecks++;state='autenticando';},
        enviar:(token,record)=>sends.push({token,record:JSON.parse(record)})
      },
      addEventListener:(key,fn)=>{windowEvents[key]=fn;}
    },
    Storage:{
      pilotPending:async()=>outbox,
      pilotAck:async(id,revision)=>{
        acks.push({id,revision});
        outbox=outbox.filter(x=>x.id!==id||x.revision!==revision);
      }
    },
    setTimeout:()=>1,setInterval:()=>2,clearTimeout(){},clearInterval(){}
  };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(root+'pilot.js','utf8')+';this.P=Pilot;',ctx);
  ctx.P.mount();
  return {ctx,button,buttonEvents,windowEvents,sends,acks,
    online(v){connected=v;},state(v){state=v;},get linkTaps(){return linkTaps;},get rechecks(){return rechecks;}};
}
test('Caja indica el envío automático sin conexión y conserva el folio hasta el ACK',async()=>{
  const order=payload(sale);
  const p=simulatePilot({connected:false,outbox:[order]});
  await p.ctx.P.pump();
  assert.equal(p.button.textContent,'Reparto · Se enviará al reconectar · 1 sin enviar');
  p.buttonEvents.click();
  assert.equal(p.linkTaps,0);
  assert.equal(p.sends.length,0);
  p.online(true);
  p.windowEvents.online();
  await p.ctx.P.pump();
  assert.equal(p.button.textContent,'Reparto · Enviando… · 1 sin enviar');
  assert.deepEqual(p.sends,[{token:'1',record:order}]);
  await p.ctx.window.pilotAck('1',order.id,order.revision,true);
  await p.ctx.P.pump();
  assert.deepEqual(p.acks,[{id:order.id,revision:order.revision}]);
  assert.equal(p.button.textContent,'Reparto · Conectada');
  assert.equal(p.sends.length,1);
});
test('al abrir sin red, no pide vincular otra vez y vuelve a comprobar una sesión pendiente',async()=>{
  const p=simulatePilot({connected:false,state:'pendiente'});
  await p.ctx.P.pump();
  assert.equal(p.button.textContent,'Reparto · Sin internet');
  assert.equal(p.rechecks,0);
  p.online(true);
  await p.ctx.P.pump();
  assert.equal(p.rechecks,1);
  await p.ctx.P.pump();
  assert.equal(p.rechecks,1);
  p.state('listo');
  p.ctx.window.pilotChanged();
  await p.ctx.P.pump();
  assert.equal(p.button.textContent,'Reparto · Conectada');
});

test('resumen usa la hora de entrega en Mérida, la tarifa del envío y no los productos',()=>{
  const waiting={...sale,time:'2026-12-10T01:00:00Z',delivery:{...sale.delivery,fee:2000}};
  const handed={...waiting,stage:'delivered',audit:[{}, {kind:'delivered',time:'2026-12-10T05:55:00Z'}]};
  const expected={entregadoMs:Date.parse('2026-12-10T05:55:00Z'),dia:'2026-12-09',comisionCentavos:2000};
  assert.equal(payload(waiting).resumen,undefined);
  assert.deepEqual(payload(handed).resumen,expected);
  assert.equal(payload(handed).cobrarCentavos,20500);
  const paid={...handed,method:'Tarjeta',audit:[...handed.audit,{kind:'pay',time:'2026-12-10T06:15:00Z'}]};
  assert.deepEqual(payload(paid).resumen,expected);
  assert.equal(payload(paid).cobrarCentavos,0);
  assert.equal(payload({...paid,stage:'void'}).resumen,undefined);
});

test('la salida requiere dirección y cocina en cualquier orden, sin tocar el cobro',()=>{
  const Model=require('../app/src/main/assets/model.js');
  const now=new Date(sale.time);
  const link=s=>sandbox.P.project(s,true);
  const empty=Model.initial({...sale,audit:[],items:[],reparto:true,deliveryPhone:'9990000002',
    delivery:{type:'delivery',colonia:'Zona de prueba',address:'  ',fee:2000}},now);
  const address={kind:'delivery-address',address:'Calle 12',reference:'Casa azul',phone:'9990000002'};
  const cook=s=>Model.transition(s,{kind:'ready'},now);
  const complete=s=>Model.transition(s,address,now);
  const kitchen=cook(empty),street=complete(empty);
  for(const before of [empty,kitchen,street]){
    assert.equal(link(before).estado,'preparando');
    assert.match(link(before).direccion,/Teléfono de entrega · 9990000002$/);
  }
  assert.throws(()=>Model.transition(kitchen,{kind:'delivered'},now),/dirección/);
  assert.throws(()=>Model.transition(street,{...address,address:'Pendiente'},now),/dirección/);
  for(const both of [cook(street),complete(kitchen)]){
    assert.equal(link(both).estado,'listo');
    assert.equal(link(both).revision,3);
    assert.equal(link(both).cobrarCentavos,20500);
    assert.equal(both.delivery.fee,2000);
    const remove=Model.transition(both,{...address,phone:''},now);
    assert.equal(link(remove).direccion,'Calle 12');
    for(const kind of ['delivered','void']){
      const end=Model.transition(both,{kind,reason:'Prueba'},now);
      assert.ok(!end.deliveryPhone);
      assert.doesNotMatch(JSON.stringify(end.audit),/9990000002/);
      assert.ok(!link(end).direccion);
      assert.throws(()=>complete(end));
    }
  }
  assert.ok(!link({...empty,delivery:{type:'pickup'}}));
  assert.ok(!link({...empty,delivery:{type:'delivery',address:'Calle 12'}}));
  const paid=complete({...kitchen,method:'Efectivo',received:50000,change:29500});
  assert.equal(link(paid).cobrarCentavos,0);assert.equal(paid.change,29500);
});
test('una revisión fallida deja pasar al siguiente folio sin esperar otro intervalo',async()=>{
  const first=payload(sale), second=payload({...sale,id:44,orderId:'23456789-xyz'});
  const p=simulatePilot({outbox:[first,second]});
  await p.ctx.P.pump();
  await p.ctx.window.pilotAck('1',first.id,first.revision,false);
  await p.ctx.P.pump();
  assert.deepEqual(p.sends.map(x=>x.record.id),[first.id,second.id]);
  await p.ctx.window.pilotAck('2',second.id,second.revision,true);
  await p.ctx.P.pump();
  assert.deepEqual(p.acks,[{id:second.id,revision:1}]);
  assert.equal(p.sends.length,2);
});
