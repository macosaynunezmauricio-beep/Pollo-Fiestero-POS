const test=require('node:test');
const assert=require('node:assert/strict');
const Model=require('../app/src/main/assets/model.js');
const Zones=require('../app/src/main/assets/zones.js');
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

test('día local y día de cierre: entregado hoy vs ayer según la auditoría',()=>{
  assert.equal(Model.localDay('2026-11-28T19:15:00Z'),'2026-11-28');
  // A las 04:30 UTC en Mérida aún es el día anterior.
  assert.equal(Model.localDay('2026-11-28T04:30:00Z'),'2026-11-27');
  const entregadoHoy={stage:'delivered',day:'2026-11-27',audit:[
    {kind:'created',time:'2026-11-28T18:00:00Z'},
    {kind:'delivered',time:'2026-11-28T19:15:00Z'}]};
  const entregadoAyer={stage:'delivered',day:'2026-11-27',audit:[
    {kind:'created',time:'2026-11-27T18:00:00Z'},
    {kind:'delivered',time:'2026-11-27T23:15:00Z'}]};
  // Manda el evento de entrega, no el día de captura del pedido.
  assert.equal(Model.closedDay(entregadoHoy),'2026-11-28');
  assert.equal(Model.closedDay(entregadoAyer),'2026-11-27');
});

test('día de cierre: anulación manda sobre la entrega previa',()=>{
  const anulado={stage:'void',day:'2026-11-26',audit:[
    {kind:'created-paid',time:'2026-11-26T18:00:00Z'},
    {kind:'delivered',time:'2026-11-26T20:00:00Z'},
    {kind:'void',time:'2026-11-28T15:00:00Z'}]};
  assert.equal(Model.closedDay(anulado),'2026-11-28');
  const anuladoSinEntrega={stage:'void',day:'2026-11-27',audit:[
    {kind:'created',time:'2026-11-27T18:00:00Z'},
    {kind:'void',time:'2026-11-27T21:00:00Z'}]};
  assert.equal(Model.closedDay(anuladoSinEntrega),'2026-11-27');
});

test('día de cierre: registro legado sin evento de cierre usa su día guardado',()=>{
  assert.equal(Model.closedDay({stage:'delivered',day:'2026-11-20'}),'2026-11-20');
  assert.equal(Model.closedDay({stage:'void',day:'2026-11-21',audit:[]}),'2026-11-21');
  // Eventos que no son de cierre no cuentan como día de cierre.
  assert.equal(Model.closedDay({stage:'delivered',day:'2026-11-22',audit:[
    {kind:'created',time:'2026-11-25T18:00:00Z'},
    {kind:'pay',time:'2026-11-25T19:00:00Z'}]}),'2026-11-22');
});

test('zonas: tarifas confirmadas, búsqueda sin acentos y manual excepcional',()=>{
  assert.equal(Zones.byId('esperanza').fee,1500);
  assert.equal(Zones.byId('waspa').fee,1500);
  assert.equal(Zones.byId('centro-cercano').fee,1500);
  assert.equal(Zones.byId('fraccionamiento-del-parque').fee,2000);
  assert.equal(Zones.byId('centro-intermedio').fee,2000);
  assert.equal(Zones.byId('san-cristobal').fee,2500);
  assert.equal(Zones.byId('mejorada').fee,2500);
  assert.equal(Zones.byId('pacabtun').fee,2500);
  assert.equal(Zones.byId('poligono-108').fee,2500);
  assert.equal(Zones.byId('kukulcan').fee,2500);
  assert.equal(Zones.byId('panteon-florido').fee,3000);
  assert.equal(Zones.byId('san-antonio-kaua-3').fee,3000);
  assert.equal(Zones.byId('mercedes-barrera').fee,3000);
  assert.ok(Zones.search('pacabt').some(z=>z.id==='pacabtun'));
  assert.ok(Zones.search('KUKULCÁN').some(z=>z.id==='nueva-kukulcan'));
  assert.ok(Zones.search('lazaro').some(z=>z.id==='lazaro-cardenas'));
  assert.equal(Zones.find('Lázaro Cárdenas').id,'lazaro-cardenas');
  assert.equal(Zones.find('Santa Lucía').id,'santa-lucia');
  assert.equal(Zones.find('Colonia que no existe'),null);
  // Los $35 no son una zona del catálogo: solo tarifa manual excepcional.
  assert.ok(!Zones.zones.some(z=>z.fee===3500));
  assert.deepEqual(Zones.manualFees,[1500,2000,2500,3000,3500]);
  const manual=Zones.manual(3500,'Plan de Ayala Sur');
  assert.deepEqual(manual,{type:'delivery',zoneId:null,colonia:'Plan de Ayala Sur',fee:3500,manual:true});
});

test('venta a domicilio: total con envío, snapshot, corrección y cobro en efectivo',()=>{
  const timestamp=new Date('2026-11-28T19:15:00Z');
  const items=[{...products.find(p=>p.id==='entero'),qty:2}];
  const delivery=Zones.delivery(Zones.byId('lazaro-cardenas'));
  assert.equal(Model.totalSale(items,delivery),38500);
  assert.equal(Model.totalSale(items,{type:'pickup',zoneId:null,colonia:null,fee:0}),37000);
  assert.equal(Model.totalSale(items,null),37000);
  const s=Model.initial({method:null,time:timestamp.toISOString(),day:Model.businessDay(timestamp),
    items,total:Model.totalSale(items,delivery),delivery},timestamp);
  assert.equal(s.total,38500);
  assert.equal(s.audit[0].after.delivery.fee,1500);
  assert.equal(s.audit[0].after.delivery.colonia,'Lázaro Cárdenas');
  // La corrección reduce productos pero conserva el envío y recompone el total.
  const corrected=Model.transition(s,{kind:'correct',quantities:[1],reason:'uno de más'},timestamp);
  assert.equal(corrected.total,20000);
  assert.equal(corrected.delivery.fee,1500);
  assert.equal(corrected.audit.at(-1).after.total,20000);
  assert.equal(corrected.audit.at(-1).after.delivery.fee,1500);
  assert.equal(corrected.audit.at(-1).before.delivery.fee,1500);
  // El efectivo se valida contra el total CON envío ($200), no solo productos.
  assert.throws(()=>Model.transition(corrected,{kind:'pay',method:'Efectivo',received:19999},timestamp),/efectivo/);
  const paid=Model.transition(corrected,{kind:'pay',method:'Efectivo',received:20500},timestamp);
  assert.equal(paid.received,20500);
  assert.equal(paid.change,500);
  assert.equal(Model.reportable(paid),true);
});

test('corte: envíos del repartidor solo de ventas reportables y sin contaminar productos',()=>{
  const cart=(id,qty)=>({...products.find(p=>p.id===id),qty});
  const conEnvio=(extra)=>({items:[cart('cuarto',1)],delivery:Zones.delivery(Zones.byId('pacabtun')),
    total:Model.totalSale([cart('cuarto',1)],Zones.delivery(Zones.byId('pacabtun'))),method:'Efectivo',...extra});
  const sales=[
    conEnvio({stage:'active'}),                                   // cobrada y vigente: cuenta
    conEnvio({stage:'void'}),                                      // anulada: no cuenta
    {...conEnvio({stage:'active'}),method:null},                   // sin cobrar: no cuenta
    {items:[cart('cuarto',1)],total:7000,method:'Tarjeta',stage:'delivered'} // mostrador: no es envío
  ];
  const r=summarize(sales.filter(Model.reportable));
  assert.deepEqual(r.deliveries,{total:2500,count:1});
  // Los pagos por método sí incluyen el envío cobrado (ese dinero entró).
  assert.deepEqual(r.payments,{Efectivo:9500,Tarjeta:7000});
  assert.equal(r.total,16500);
  // El envío no aparece como producto ni suma cuartos/gramos/complementos.
  assert.deepEqual(Object.keys(r.products),['Cuarto de pollo']);
  assert.equal(r.quarters,2);
  assert.equal(r.grams,0);
  assert.equal(r.sides,0);
});
