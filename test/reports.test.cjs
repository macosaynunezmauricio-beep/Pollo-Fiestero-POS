const test=require('node:test');
const assert=require('node:assert/strict');
const {period,series,adjacent,cashCut}=require('../app/src/main/assets/reports.js');
test('semana de lunes a domingo cruzando mes y año',()=>{
 const r=period('2027-01-01','week');
 assert.equal(r.first,'2026-12-28'); assert.equal(r.last,'2027-01-03');
 assert.equal(adjacent(r,1),'2027-01-04'); assert.equal(adjacent(r,-1),'2026-12-27');
 const points=series(r,[{day:'2026-12-29',total:2400},{day:'2026-12-29',total:1500}],'2027-01-01');
 assert.deepEqual(points.map(p=>p.total),[0,3900,0,0,0,null,null]);
});
test('el mes respeta febrero bisiesto y el año suma cada mes',()=>{
 assert.equal(period('2024-02-01','month').last,'2024-02-29');
 const report=series(period('2024-01-01','year'),[{day:'2024-02-29',total:150}], '2024-03-01');
 assert.equal(report.length,12);assert.equal(report[1].total,150);assert.equal(report[2].total,0);assert.equal(report[3].total,null);
});

test('cuadre de efectivo: fondo, retiros, diferencia y conteo cero',()=>{
  const cut=cashCut;
  assert.deepEqual(cut(20500),{expected:20500,difference:null});
  assert.deepEqual(cut(20500,10000,2000,29000),{expected:28500,difference:500});
  assert.deepEqual(cut(20500,10000,2000,28000),{expected:28500,difference:-500});
  assert.deepEqual(cut(20500,10000,2000,28500),{expected:28500,difference:0});
  assert.deepEqual(cut(20500,0,0,0),{expected:20500,difference:-20500});
  assert.equal(cut(20500,0,30000,0),null);
  assert.equal(cut(20500,NaN,0,0),null);
});

const Model=require('../app/src/main/assets/model.js');
const {insights,comparison}=require('../app/src/main/assets/reports.js');
const order=(day,qty=1,extra={})=>({day,time:day+'T18:30:00Z',method:'Efectivo',stage:'delivered',
 total:18500*qty,items:[{...Model.products[0],qty}],...extra});
test('compara lapsos equivalentes sin desbordar febrero ni incluir días posteriores',()=>{
 const prev=(day,mode,today=day)=>comparison(period(day,mode),today).last;
 assert.equal(prev('2026-12-18','week'),'2026-12-11');
 assert.equal(prev('2024-03-30','month'),'2024-02-29');
 assert.equal(prev('2024-02-29','year'),'2023-02-28');
 assert.equal(prev('2026-02-14','month','2026-12-18'),'2026-01-31');
 assert.equal(prev('2027-01-01','year'),'2026-01-01');
});
test('separar ventas por cobro y demanda al recibir, sin anulados ni días en blanco',()=>{
 const today='2026-12-18';
 const data=insights(period(today,'week'),[
   order('2026-12-07',2),order('2026-12-12',4),
   order('2026-12-13',1,{paidDay:'2026-12-14'}),
   order('2026-12-16',2),order(today,1),order(today,90,{stage:'void'}),
   order(today,1,{stage:'active',method:null}),order('2026-12-19',5)
 ],today,Model);
 assert.equal(data.totalBefore,37000);
 assert.equal(data.delta,100);
 assert.equal(data.count,3);
 assert.equal(data.average,24667);
 assert.deepEqual(data.high,['2026-12-16',37000]);
 assert.deepEqual(data.low,['2026-12-14',18500]);
 assert.equal(data.peak,3);
 assert.equal(data.hour,12);
 assert.deepEqual(data.products,[{name:'Pollo entero',qty:4,before:2}]);
});
test('sin base no inventa un crecimiento, sin cobros sigue contando la carga',()=>{
 const today='2026-12-18';
 const data=insights(period(today,'month'),[order(today,1,{stage:'ready',method:null})],today,Model);
 assert.equal(data.delta,null);
 assert.equal(data.count,0);
 assert.equal(data.peak,1);
 assert.equal(data.low,null);
 assert.deepEqual(data.products,[]);
});
test('los productos del periodo anterior que dejaron de venderse también aparecen',()=>{
 const today='2026-12-18';
 const data=insights(period(today,'month'),[order('2026-11-01',1),
   order(today,1,{items:[{...Model.products[1],qty:1}],total:35000})],today,Model);
 assert.deepEqual(data.products,[{name:'Dos pollos',qty:1,before:0},{name:'Pollo entero',qty:0,before:1}]);
});
