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
