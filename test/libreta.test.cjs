const test=require('node:test');
const assert=require('node:assert/strict');
const Model=require('../app/src/main/assets/model.js');
const Notebook=require('../app/src/main/assets/libreta.js');
const Inventory=require('../app/src/main/assets/inventory.js');
const Cash=require('../app/src/main/assets/cut.js');
const Reports=require('../app/src/main/assets/reports.js');
const day='2026-12-23',now=new Date(day+'T18:00:00Z');
const photo={formato:'PF-LIBRETA-1',fecha:day,productos:[{id:'dos',cantidad:1},{id:'entero',cantidad:1},{id:'cuarto',cantidad:1}],
  pagos:{efectivo:405,transferencia:200,tarjeta:0}};
const parse=(patch={})=>Notebook.parse(JSON.stringify({...photo,...patch}),day);
function store(rows=[],orders=[],extra={},rules=[]){
  return Notebook.append(rows,orders,rules,{...parse(),stamp:Notebook.context(rows,orders,day).stamp,...extra},now);
}
test('tres pollos y cuarto · $605 en dos medios sin crear pedido ni hora',()=>{
  const rows=store(),row=rows[0],report=Model.summarize(rows);
  assert.equal(row.total,60500);
  assert.equal(report.quarters,13);
  assert.equal(report.payments.Transferencia,20000);
  assert.equal(Model.dayHistory(rows,day).placed.length,0);
  assert.equal(Model.dayHistory(rows,day).charged.length,1);
  assert.equal(Cash.inRange(rows,{day,start:'08:00',end:'16:00'}).length,0);
  assert.equal(Cash.inRange(rows,{day,start:'00:00',end:'23:59'}).length,1);
  const insights=Reports.insights(Reports.period(day,'week'),rows,day,Model);
  assert.deepEqual([insights.count,insights.average,insights.peak,insights.products.length],[0,0,0,3]);
});
test('dudas, importes, datos desconocidos y productos repetidos se validan sin redondear a escondidas',()=>{
  for(const patch of [{fecha:'2026-02-29'},{fecha:'2026-12-24'},{formato:'otro'},{caja:1455},{aporte:300},
    {pagos:{tarjeta:1.001}},{pagos:{efectivo:'405'}},{productos:[{id:'no-existe',cantidad:1}]},
    {productos:[{id:'medio',cantidad:0.5}]},{productos:[{id:'dos',cantidad:-1}]},
    {productos:[photo.productos[0],photo.productos[0]]},{productos:[{id:'granel',cantidad:1}]}])
    assert.throws(()=>parse(patch));
  assert.throws(()=>Notebook.parse(JSON.stringify(photo).replace('"efectivo"','"efectivo":1,"efectivo"'),day));
  assert.throws(()=>Notebook.check(parse({pagos:{efectivo:null}})),/métodos/);
  assert.throws(()=>Notebook.check(parse({total:600})),/anotado/);
  assert.throws(()=>Notebook.check(parse({envios:20})),/pagos/);
  assert.equal(Notebook.check(parse({total:605})),60500);
});
test('revisión por día, sin solapamiento silencioso ni escrituras desde una revisión caducada',()=>{
  const rows=store(),order={day,id:9,method:'Tarjeta',total:18500,items:[]};
  assert.throws(()=>store(rows),/corrección/);
  assert.throws(()=>store(rows,[],{replace:true,reason:'Reintento',items:parse().items.reverse()}),/ya está/);
  assert.throws(()=>store([],[order]),/folios/);
  assert.throws(()=>store([],[order],{mixed:true,stamp:Notebook.context([],[],day).stamp}),/Cambió/);
  assert.throws(()=>store(rows,[],{stamp:Notebook.context([],[],day).stamp}),/Cambió/);
  const next=store(rows,[],{replace:true,reason:'Pago',split:{Efectivo:0,Tarjeta:60500,Transferencia:0}});
  assert.equal(Model.summarize(Notebook.active(next)).payments.Tarjeta,60500);
  assert.equal(Notebook.active(next).length,1);
  assert.equal(Notebook.active(store(next,[],{replace:true,reason:'Día incorrecto',removed:true})).length,0);
  for(const patch of [{total:0},{method:'Efectivo'},{revision:4},{id:22},{split:{Efectivo:0}},{items:[{...rows[0].items[0],qty:1,price:60500,quarters:0}]}])
    assert.equal(Notebook.validate([{...rows[0],...patch}]),false);
});
test('granel, complementos, tarifas de envío y reglas de existencias en un resumen sin folios',()=>{
  const parsed=parse({productos:[{id:'granel',cantidad:2,precio:150},{id:'granelt',cantidad:1,precio:20},
    {id:'papas',cantidad:2,precio:25.50}],envios:30,pagos:{efectivo:401,tarjeta:0,transferencia:0}});
  const rows=store([],[],parsed,[{from:'granel',id:'arroz',amount:1}]),report=Model.summarize(rows);
  assert.equal(report.total,40100);
  assert.equal(report.grams,2*Model.bulk(15000).grams);
  assert.equal(report.notebookFees,3000);
  assert.equal(report.deliveries.count,0);
  const stock=Inventory.rows([],rows,day);
  assert.equal(stock.find(x=>x.id==='arroz').recorded,2);
  assert.equal(stock.find(x=>x.id==='arroz').fromNotebook,2);
  const snapshot={day,rows:stock.filter(Inventory.relevant)};
  assert.equal(Inventory.validateSnapshot(snapshot,day),true);
  snapshot.rows[0].fromNotebook++;
  assert.equal(Inventory.validateSnapshot(snapshot,day),false);
  assert.equal(stock.find(x=>x.id==='granelt').recorded,500);
  assert.equal(stock.find(x=>x.id==='papas').recorded,2);
});
