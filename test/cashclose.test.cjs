'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Close=require('../app/src/main/assets/cut.js');

const now=new Date('2026-12-04T00:00:00.000Z');
const sameDay={day:'2026-12-03',start:'08:00',end:'12:59'};
const afternoon={day:'2026-12-03',start:'13:00',end:'17:00'};
const initial={...sameDay,cashSales:40000,gross:60000,delivery:5000,orders:4,
  opening:15000,withdrawals:5000,counted:49000,expected:50000,difference:-1000};
const later={...initial,...afternoon};
test('turno sigue la fecha de Mérida y la hora de cobro, con minutos extremos inclusivos',()=>{
  assert.deepEqual(Close.local('2026-12-03T05:59:59.999Z'),{day:'2026-12-02',time:'23:59'});
  assert.deepEqual(Close.local('2026-12-03T06:00:00.000Z'),{day:'2026-12-03',time:'00:00'});
  const sales=[
    {id:1,time:'2026-12-03T01:00:00.000Z',paidAt:'2026-12-03T14:00:00.000Z'},
    {id:2,time:'2026-12-03T18:59:59.999Z'},
    {id:3,time:'2026-12-03T19:00:00.000Z'},
    {id:4,time:'2026-12-03T13:59:59.999Z'},
    {id:5,time:'no es fecha'},
  ];
  assert.deepEqual(Close.inRange(sales,sameDay).map(x=>x.id),[1,2]);
  assert.deepEqual(Close.inRange(sales,afternoon).map(x=>x.id),[3]);
  assert.deepEqual(Close.inRange(sales,{...sameDay,start:'13:00'}),[]);
});
test('cierre no permite futuro, fechas inexistentes ni rangos inversos',()=>{
  assert.equal(Close.canClose({...sameDay,end:'18:00'},now),true);
  assert.equal(Close.canClose({...sameDay,end:'18:01'},now),false);
  assert.equal(Close.canClose({...sameDay,day:'2026-12-04'},now),false);
  assert.equal(Close.canClose({...sameDay,day:'2026-02-30'},now),false);
  assert.equal(Close.canClose({...sameDay,start:'12:00',end:'11:00'},now),false);
  assert.throws(()=>Close.append([],{...initial,end:'18:05'},now),/futuro/);
});
test('los turnos no se superponen; corregir exige motivo y preserva el cierre previo',()=>{
  const first=Close.append([],initial,now);
  assert.equal(first[0].revision,1);
  assert.equal(first[0].reason,'');
  const two=Close.append(first,later,now);
  assert.equal(two.length,2);
  assert.equal(first.length,1);
  assert.throws(()=>Close.append(two,{...initial,end:'13:00'},now),/coincide/);
  assert.throws(()=>Close.append(two,initial,now),/por qué/);
  const revised=Close.append(two,{...initial,counted:50000,difference:0,reason:'  Reconteo  '},now);
  assert.equal(revised.length,3);
  assert.equal(revised[0].counted,49000);
  assert.equal(revised[0].difference,-1000);
  assert.equal(Close.latest(revised,initial).reason,'Reconteo');
  assert.equal(Close.latest(revised,initial).revision,2);
  assert.equal(Close.latest(revised,later).revision,1);
  assert.ok(Close.validateStored(revised));
});
test('el respaldo rechaza totales inconsistentes, duplicados y una corrección sin original',()=>{
  const [row]=Close.append([],initial,now);
  assert.ok(Close.validateStored([]));
  assert.ok(Close.validateStored([row]));
  assert.equal(Close.validateStored({}),false);
  assert.equal(Close.validateStored([row,{...row}]),false);
  assert.equal(Close.validateStored([{...row,counted:0}]),false);
  assert.equal(Close.validateStored([{...row,revision:2,reason:'Corrección'}]),false);
  assert.equal(Close.validateStored([row,{...row,start:'12:58',end:'15:00'}]),false);
  assert.equal(Close.validateStored([{...row,savedAt:'2026-12-03T15:00:00Z'}]),false);
  const cents=Close.append([],{...initial,counted:0,difference:-50000},now);
  assert.equal(cents[0].counted,0);
});
