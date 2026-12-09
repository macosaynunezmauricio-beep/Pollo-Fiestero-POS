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
test('corte agrupado: familias con totales por grupo y por presentación',()=>{
  const cart=(id,qty)=>({...products.find(p=>p.id===id),qty});
  // Las ventas llegan mezcladas: primero complementos, al final pollo.
  const sales=[
    {items:[cart('platano',2),cart('spaghetti',1)],total:9500,method:'Efectivo'},
    {items:[cart('pc500',1),cart('pc250',2)],total:44500,method:'Tarjeta'},
    {items:[cart('entero',1),cart('cuarto',2)],total:32500,method:'Efectivo'},
    {items:[cart('pc500',1)],total:20500,method:'Efectivo'}
  ];
  const r=summarize(sales);
  const [pollo,poc,comp]=r.productGroups;
  assert.equal(pollo.group,0);assert.equal(pollo.name,'Pollo');
  assert.equal(pollo.qty,3);assert.equal(pollo.total,32500);assert.equal(pollo.quarters,6);
  assert.deepEqual(pollo.items,[{name:'Pollo entero',qty:1,total:18500},{name:'Cuarto de pollo',qty:2,total:14000}]);
  assert.equal(poc.group,1);assert.equal(poc.name,'Poc-chuc');
  assert.equal(poc.qty,4);assert.equal(poc.total,65000);assert.equal(poc.grams,1500);
  assert.deepEqual(poc.items,[{name:'¼ kg de poc-chuc',qty:2,total:24000},{name:'½ kg de poc-chuc',qty:2,total:41000}]);
  assert.equal(comp.group,2);assert.equal(comp.name,'Complementos');
  assert.equal(comp.qty,3);assert.equal(comp.total,9500);
  assert.deepEqual(comp.items,[{name:'Spaghetti rojo',qty:1,total:2500},{name:'Plátano frito',qty:2,total:7000}]);
  // El desglose plano por producto se mantiene intacto.
  assert.deepEqual(r.products['Pollo entero'],{qty:1,total:18500});
  assert.deepEqual(r.products['½ kg de poc-chuc'],{qty:2,total:41000});
});
test('corte agrupado: el granel cae en Poc-chuc, suma gramos y va al final del grupo',()=>{
  const cart=(id,qty)=>({...products.find(p=>p.id===id),qty});
  const items=[{...bulk(15000),qty:2},cart('pc1000',1),{...bulk(20500),qty:1}];
  const r=summarize([{items,total:total(items),method:'Efectivo'}]);
  assert.equal(r.productGroups.length,1);
  const poc=r.productGroups[0];
  assert.equal(poc.group,1);assert.equal(poc.name,'Poc-chuc');
  assert.equal(poc.qty,4);assert.equal(poc.total,87500);assert.equal(poc.grams,2232);
  // Las dos líneas a granel se juntan en una sola presentación, tras el kilo.
  assert.deepEqual(poc.items,[{name:'Kilo de poc-chuc',qty:1,total:37000},{name:'Poc-chuc a granel',qty:3,total:50500}]);
});
test('corte agrupado: el orden de grupos sigue el catálogo aunque la venta venga al revés',()=>{
  const cart=(id,qty)=>({...products.find(p=>p.id===id),qty});
  const items=[cart('crema',1),cart('pc250',1),cart('medio',1)];
  const r=summarize([{items,total:total(items),method:'Tarjeta'}]);
  assert.deepEqual(r.productGroups.map(g=>g.group),[0,1,2]);
  assert.deepEqual(r.productGroups.map(g=>g.name),['Pollo','Poc-chuc','Complementos']);
});
test('corte agrupado: grupo por id cuando falta y Otros cuando no se conoce',()=>{
  const sinGrupo={id:'medio',name:'Medio pollo',price:12000,qty:1};
  const raro={id:'misterio',name:'Producto raro',price:1000,qty:2};
  const r=summarize([{items:[raro,sinGrupo],total:14000,method:'Efectivo'}]);
  assert.deepEqual(r.productGroups.map(g=>g.name),['Pollo','Otros']);
  assert.equal(r.productGroups[0].qty,1);
  const otros=r.productGroups[1];
  assert.equal(otros.group,-1);assert.equal(otros.qty,2);assert.equal(otros.total,2000);
  assert.deepEqual(otros.items,[{name:'Producto raro',qty:2,total:2000}]);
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
  assert.equal(Zones.byId('poligono-itzimna').fee,2500);
  assert.ok(Zones.search('itzimna').some(z=>z.id==='poligono-itzimna'));
  assert.equal(Zones.find('Polígono Itzimná').id,'poligono-itzimna');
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

test('Villa Fontana: aparece por nombre y añade exactamente $20 al pedido',()=>{
  const matches=Zones.search('villa fontana');
  assert.equal(matches.length,1);
  const zone=Zones.find('Villa Fontana');
  assert.equal(matches[0],zone);
  assert.equal(Zones.byId('villa-fontana'),zone);
  const delivery=Zones.delivery(zone);
  assert.deepEqual(delivery,{type:'delivery',zoneId:'villa-fontana',colonia:'Villa Fontana',fee:2000});
  const items=[{...products.find(p=>p.id==='entero'),qty:1}];
  assert.equal(Model.totalSale(items,delivery)-Model.total(items),2000);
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
  assert.deepEqual(r.deliveries,{total:2500,count:1,gross:9500});
  // Los pagos por método sí incluyen el envío cobrado (ese dinero entró).
  assert.deepEqual(r.payments,{Efectivo:9500,Tarjeta:7000});
  assert.equal(r.total,16500);
  // El envío no aparece como producto ni suma cuartos/gramos/complementos.
  assert.deepEqual(Object.keys(r.products),['Cuarto de pollo']);
  assert.equal(r.quarters,2);
  assert.equal(r.grams,0);
  assert.equal(r.sides,0);
});
test('extras nuevos: precios del catálogo y frijoles charros por presentación',()=>{
  const price=id=>products.find(p=>p.id===id)?.price;
  assert.equal(price('arroz'),2000);
  assert.equal(price('sopa'),3000);
  assert.equal(price('salsa-tomate-pollo'),1500);
  assert.equal(price('salsa-tomate-poc'),1500);
  assert.equal(price('salsa-verde'),1500);
  assert.equal(price('charro'),3500);
  assert.equal(products.find(p=>p.id==='charro').name,'Frijoles charros ½ litro');
  assert.equal(price('charro4'),2000);
  assert.equal(products.find(p=>p.id==='charro4').name,'Frijoles charros ¼ litro');
  for(const id of ['arroz','sopa','salsa-tomate-pollo','salsa-tomate-poc','salsa-verde','charro4'])
    assert.equal(products.find(p=>p.id===id).group,2);
});
test('Refresco es un solo complemento de $25 sin variantes',()=>{
  const matches=products.filter(p=>p.name.toLowerCase().includes('refresco'));
  assert.equal(matches.length,1);
  const p=matches[0];
  assert.deepEqual([p.id,p.name,p.price,p.group,p.image,p.quarters,p.grams],
    ['refresco','Refresco',2500,2,'refresco',0,0]);
  assert.equal(Model.total([{...p,qty:2}]),5000);
});
test('tortillas a granel: tarifa plana de $40 el kilo, límites e identidad',()=>{
  const {bulkTortillas,isBulk}=Model;
  assert.equal(bulkTortillas(1000).grams,250);
  assert.equal(bulkTortillas(2000).grams,500);
  assert.equal(bulkTortillas(4000).grams,1000);
  assert.equal(bulkTortillas(4000).rate,4000);
  assert.equal(bulkTortillas(4000).group,2);
  assert.equal(bulkTortillas(4000).name,'Tortillas a granel');
  for(const cents of [499,12001,1000.5,NaN])assert.equal(bulkTortillas(cents),null);
  assert.ok(isBulk('granel-15000'));assert.ok(isBulk('granelt-2000'));
  assert.ok(!isBulk('entero'));assert.ok(!isBulk(undefined));
  // El borrador con tortillas ya correctas no cambia de objeto.
  const order={id:'x',items:[{...bulkTortillas(2000),qty:1}]};
  assert.equal(refreshBulkDraft(order),order);
});
test('corte agrupado: las tortillas a granel son una presentación de Complementos',()=>{
  const {bulkTortillas}=Model;
  const cart=(id,qty)=>({...products.find(p=>p.id===id),qty});
  const sales=[
    {items:[{...bulkTortillas(2000),qty:1},{...bulkTortillas(4000),qty:1},cart('arroz',2)],total:10000,method:'Efectivo'},
    {items:[{...bulk(15000),qty:1}],total:15000,method:'Efectivo'}
  ];
  const r=summarize(sales);
  const comp=r.productGroups.find(g=>g.group===2);
  assert.equal(comp.grams,1500);
  assert.equal(comp.total,10000);
  assert.deepEqual(comp.items.find(i=>i.name==='Tortillas a granel'),{name:'Tortillas a granel',qty:2,total:6000});
  assert.deepEqual(comp.items.find(i=>i.name==='Arroz'),{name:'Arroz',qty:2,total:4000});
  const poc=r.productGroups.find(g=>g.group===1);
  assert.deepEqual(poc.items,[{name:'Poc-chuc a granel',qty:1,total:15000}]);
});

test('el corte no suma tortillas a los kilos de poc-chuc',()=>{
  const items=[{...Model.bulk(15000),qty:1},{...Model.bulkTortillas(4000),qty:1}];
  const delivery=Zones.delivery(Zones.find('Villa Fontana'));
  const total=Model.totalSale(items,delivery);
  const summary=Model.summarize([{items,total,delivery,method:'Efectivo'}]);
  assert.equal(summary.grams,366);
  assert.equal(summary.productGroups.find(g=>g.group===2).grams,1000);
  assert.equal(summary.total,21000);
  assert.equal(summary.deliveries.total,2000);
});

test('el domicilio del pedido queda en el folio y un envío no sale entregado al cobrar',()=>{
  const time=new Date('2026-12-02T20:00:00.000Z');
  const zone=Zones.delivery(Zones.find('Villa Fontana'));
  const delivery=Model.deliveryWithAddress(zone,' Calle 3 #5 ',' Puerta azul ');
  assert.deepEqual(delivery,{...zone,address:'Calle 3 #5',reference:'Puerta azul'});
  assert.equal(zone.address,undefined);
  const items=[{...products.find(p=>p.id==='entero'),qty:1}];
  const input={items,delivery,total:Model.totalSale(items,delivery),method:'Tarjeta',day:Model.businessDay(time)};
  const door=Model.initial(input,time,true);
  assert.equal(door.stage,'active');
  assert.equal(door.total,20500);
  assert.equal(door.audit[0].after.delivery.address,'Calle 3 #5');
  const ready=Model.transition(door,{kind:'ready'},time);
  const done=Model.transition(ready,{kind:'delivered'},time);
  assert.equal(done.stage,'delivered');
  assert.equal(done.delivery.reference,'Puerta azul');
  assert.equal(Model.initial({...input,delivery:{type:'pickup'}},time,true).stage,'delivered');
});

test('colonias locales: tarifa oficial, alta normalizada, límites y precio histórico',async()=>{
  assert.equal(Zones.find('San Antonio Kaua').fee,2500);
  assert.equal(Zones.find('San Antonio Kaua II').fee,3000);
  assert.equal(Zones.find('fidel velazquez 5a etapa').fee,2500);
  assert.equal(Zones.find('Fidel Velázquez 2ª Etapa').fee,2500);
  assert.equal(Zones.find('Mulchechén').fee,3000);
  assert.match(Zones.find('Mulchechén').note,/Mérida.*Kanasín/);
  assert.equal(Zones.find('Jardines del Norte'),null);
  let saved;
  global.Storage={getSetting:async()=>saved,updateSetting:async(key,fn)=>{
    assert.equal(key,'deliveryZones');return saved=fn(saved);
  }};
  try{
    const zone=await Zones.add('  Colón   piloto  ',2450);
    assert.deepEqual(zone,{name:'Colón piloto',id:'custom-colon-piloto',fee:2450});
    assert.equal(Zones.find('COLOn     PILOTO').id,zone.id);
    assert.equal(Zones.search('colon piloto')[0].fee,2450);
    assert.deepEqual(Zones.delivery(zone),{type:'delivery',zoneId:zone.id,colonia:'Colón piloto',fee:2450});
    assert.equal(Zones.validateStored(saved),true);
    await Zones.load();
    assert.equal(Zones.byId(zone.id).fee,2450);
    await assert.rejects(Zones.add('colon piloto',3000),/ya está/);
    await assert.rejects(Zones.add('Villa  Fontána',2800),/ya está/);
    await assert.rejects(Zones.add('Colonia excepcional',3500),/tarifa manual/);
    await assert.rejects(Zones.add('Jardines del Norte II',2500),/fuera de cobertura/);
    await assert.rejects(Zones.add('Mulchechén Kanasin',3000),/fuera de cobertura/);
    assert.equal(Zones.isOutside('Mulchechén (Kanasín)'),true);
    assert.equal(Zones.isOutside('Colonia San Pedro Cholul'),true);
    assert.equal(Zones.validateStored([{...zone,fee:4500}]),false);
    const historic={type:'delivery',zoneId:'fidel-velazquez',colonia:'Fidel Velázquez',fee:2000};
    assert.equal(Model.feeOf(historic),2000);
  }finally{delete global.Storage;}
});

test('un folio que se entrega, cobra o anula después conserva su fecha de origen',()=>{
  const item={...products.find(p=>p.id==='entero'),qty:1};
  const first=new Date('2026-12-06T05:59:00Z'),next=new Date('2026-12-06T06:01:00Z');
  const placed=Model.initial({id:1,day:Model.businessDay(first),time:first.toISOString(),total:18500,items:[item],method:null},first);
  assert.equal(placed.day,'2026-12-05');
  assert.deepEqual(Model.dayHistory([placed],placed.day),{charged:[],placed:[placed],other:[],lateRecords:[]});
  const ready=Model.transition(placed,{kind:'ready'},next);
  const delivered=Model.transition(ready,{kind:'delivered'},next);
  assert.equal(Model.orderDates(delivered).delivered,'2026-12-06');
  assert.equal(Model.orderDates(delivered).paid,null);
  const paid=Model.transition(delivered,{kind:'pay',method:'Efectivo',received:20000},next);
  assert.deepEqual(Model.orderDates(paid),{placed:'2026-12-05',paid:'2026-12-06',delivered:'2026-12-06',voided:null});
  assert.deepEqual(Model.dayHistory([paid],'2026-12-05'),{charged:[],placed:[paid],other:[],lateRecords:[]});
  assert.deepEqual(Model.dayHistory([paid],'2026-12-06'),{charged:[paid],placed:[],other:[],lateRecords:[]});
  const voided=Model.transition(paid,{kind:'void',reason:'Cancelado',refunded:true},new Date('2026-12-07T15:00:00Z'));
  assert.equal(Model.orderDates(voided).voided,'2026-12-07');
  assert.equal(Model.orderDates(voided).delivered,'2026-12-06');
  assert.deepEqual(Model.dayHistory([voided],'2026-12-05').placed,[voided]);
  assert.deepEqual(Model.dayHistory([voided],'2026-12-07').other,[voided]);
  assert.deepEqual(Model.orderDates({day:placed.day,method:'Tarjeta'}),{placed:placed.day,paid:placed.day,delivered:null,voided:null});
});

test('permite registrar o corregir fecha real del cobro sin cambiar efectivo, productos ni hora de captura',()=>{
  const Close=require('../app/src/main/assets/cut.js');
  const origin=new Date('2026-12-05T20:00:00Z'),recorded=new Date('2026-12-06T16:00:00Z');
  const t=Model.initial({id:4,day:'2026-12-05',time:origin.toISOString(),method:null,total:18500,
    items:[{...products[0],qty:1}]},origin);
  const pay={kind:'pay',method:'Efectivo',received:20000};
  for(const paymentDay of ['', '2026-12-04','2026-12-07','2026-11-31','2026-12-5'])
    assert.throws(()=>Model.transition(t,{...pay,paymentDay},recorded),/fecha válida/);
  const late=Model.transition(t,{...pay,paymentDay:'2026-12-05'},recorded);
  assert.equal(late.paidAt,recorded.toISOString());
  assert.equal(Model.paymentTimeKnown(late),false);
  assert.equal(Model.dayHistory([late],'2026-12-05').charged[0],late);
  assert.deepEqual(Model.dayHistory([late],'2026-12-06').charged,[]);
  assert.deepEqual(Model.dayHistory([late],'2026-12-06').lateRecords,[late]);
  assert.deepEqual(Close.inRange([late],{day:'2026-12-05',start:'00:00',end:'23:59'}),[late]);
  assert.deepEqual(Close.inRange([late],{day:'2026-12-05',start:'08:00',end:'16:00'}),[]);
  assert.deepEqual(Close.inRange([late],{day:'2026-12-06',start:'00:00',end:'23:59'}),[]);
  const live=Model.transition(t,pay,recorded);
  assert.throws(()=>Model.transition(live,{kind:'payment-date',paymentDay:'2026-12-05'},recorded),/motivo/);
  const changed=Model.transition(live,{kind:'payment-date',paymentDay:'2026-12-05',reason:'Ya se pagó en físico'},recorded);
  assert.equal(changed.change,1500);assert.equal(changed.received,20000);
  assert.equal(changed.paidAt,live.paidAt);assert.equal(changed.items,live.items);
  assert.deepEqual([changed.audit.at(-1).before.paidDay,changed.audit.at(-1).after.paidDay],['2026-12-06','2026-12-05']);
});
